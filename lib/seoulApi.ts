import type { FacilityTag } from '@/lib/utils/facilityTags';
import { cleanCourtName } from '@/lib/utils/courtName';
import { facilityIdentityOf } from '@/lib/utils/tennisDistrictStats';
import http from 'node:http';
import { getKSTDateString, parseKST } from '@/lib/date';
import { createClient } from '@supabase/supabase-js';
import { getIndependentCourts, TEMPORARY_CLOSURE_STATUS } from '@/lib/data/independentCourts';
import { fetchWithin, OPTIONAL_READ_MS } from '@/lib/fetchWithin';
import { confirmOpenedCourts, resolveStatuses, restoreStatuses, type SavedStatusRow } from '@/lib/receptionStatus';
import { getEnrichmentOperatingHours, getEnrichmentImageUrl } from '@/lib/data/facilityEnrichment';

const API_KEY = process.env.SEOUL_OPEN_DATA_KEY;
const BASE_URL = 'http://openAPI.seoul.go.kr:8088';
const REQUEST_TIMEOUT_MS = 8_000;
const MAX_RETRIES = 2;
const RETRY_DELAYS_MS = [1_000, 2_000] as const;
// 조금씩 계속 오는 응답도 이 시간이면 끊는다. 모든 요청이 함께 기다리는 조회라 끝나지 않으면 안 된다.
const REQUEST_DEADLINE_MS = 30_000;
// 서울시가 답하지 않은 뒤, 예전 목록이 있으면 이만큼 지나서 다시 묻는다.
const RETRY_AFTER_FAILURE_MS = 60_000;
// 다시 물을 때 예전 목록을 두고 새 목록을 기다리는 시간
const RETRY_PATIENCE_MS = 3_000;
const SNAPSHOT_TIMEOUT_MS = 8_000;
const CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes (matches ISR revalidate interval)
const PAGE_SIZE = 1000;
const MAX_FETCHABLE_ROWS = 5000;
const INCLUDE_INDEPENDENT_COURTS = process.env.NODE_ENV !== 'test';
// Minimum Seoul-API tennis courts required before overwriting the durable snapshot —
// prevents persisting a degraded/sparse response (e.g. partial outage) over a good one.
export const SNAPSHOT_MIN_SEOUL_COURTS = 10;

// 서울시 25개 구
const SEOUL_DISTRICTS = [
    '강남구', '강동구', '강북구', '강서구', '관악구', '광진구', '구로구', '금천구',
    '노원구', '도봉구', '동대문구', '동작구', '마포구', '서대문구', '서초구', '성동구',
    '성북구', '송파구', '양천구', '영등포구', '용산구', '은평구', '종로구', '중구', '중랑구'
];

export interface SeoulService {
    SVCID: string;
    MAXCLASSNM: string; // e.g. "체육시설"
    MINCLASSNM: string; // e.g. "테니스장"
    SVCSTATNM: string; // e.g. "접수중", "예약마감"
    SVCNM: string; // Service Name
    PAYATNM: string; // Payment Method e.g. "유료", "무료"
    PLACENM: string; // Place Name
    USETGTINFO: string; // Target Audience
    SVCURL: string; // URL
    X: string; // Longitude
    Y: string; // Latitude
    SVCOPNBGNDT: string; // Service Open Begin Date
    SVCOPNENDDT: string; // Service Open End Date
    RCPTBGNDT: string; // Receipt Begin Date
    RCPTENDDT: string; // Receipt End Date
    AREANM: string; // Area Name e.g. "강남구"
    IMGURL: string; // Image URL
    DTLCONT: string; // Detail Content
    TELNO: string; // Tel No
    V_MIN: string; // Start Time
    V_MAX: string; // End Time
    REVSTDDAYNM: string; // 취소 기준일 이름
    REVSTDDAY: string; // 취소 기준일. 공식 페이지의 '취소기간: 이용일 N일 전까지'의 N이며 예약 기한이 아니다
    /** Precomputed by toCourtListItem() when DTLCONT is stripped from list payloads. */
    FACILITY_TAGS?: FacilityTag[];
}

export interface SeoulApiResponse {
    ListPublicReservationSport?: {
        list_total_count: number;
        RESULT: {
            CODE: string;
            MESSAGE: string;
        };
        row: SeoulService[];
    };
}

interface TennisDataCache {
    data: SeoulService[];
    timestamp: number;
    /** True when some additional Seoul API pages failed, so rows may be missing. */
    isPartial?: boolean;
}

let tennisDataCache: TennisDataCache | null = null;

export interface ServedDataMeta {
    /** ISO timestamp of when the SERVED data was actually fetched (not request time). */
    lastUpdatedAt: string;
    /** True when the served data is a fallback / older than the cache TTL. */
    isStale: boolean;
    /**
     * True when valid SVCIDs may be missing: some Seoul API pages failed, the
     * response had almost no courts, or only independent courts could be served.
     */
    isPartial?: boolean;
}

// Metadata about the most recent fetchTennisAvailability() result so callers can
// surface honest staleness instead of stamping the response with request time.
// Per-instance module state; concurrent requests in an instance share the same
// cache so they observe a consistent value.
let lastServedMeta: ServedDataMeta = { lastUpdatedAt: new Date(0).toISOString(), isStale: false };

export function getServedDataMeta(): ServedDataMeta {
    return lastServedMeta;
}

interface LoadedCourts {
    courts: SeoulService[];
    meta: ServedDataMeta;
}

function loaded(courts: SeoulService[], timestampMs: number, forceStale = false, isPartial = false): LoadedCourts {
    return {
        courts,
        meta: {
            lastUpdatedAt: new Date(timestampMs).toISOString(),
            isStale: forceStale || Date.now() - timestampMs >= CACHE_TTL_MS,
            isPartial,
        },
    };
}

/** 돌려주기 바로 전에 부른다. 부른 쪽이 getServedDataMeta()로 이 목록의 정보를 읽는다. */
function serve({ courts, meta }: LoadedCourts): SeoulService[] {
    lastServedMeta = meta;
    return courts;
}

/**
 * Courts that Seoul API still lists but whose reservations actually use
 * independent (non-Seoul) systems.  The Seoul API entries show misleading
 * statuses like "접수중" even though yeyak.seoul.go.kr cannot accept bookings.
 * These are replaced by corrected entries in independentCourts.ts.
 */
const SEOUL_API_EXCLUDED_COURTS: ReadonlyArray<{ areanm: string; keyword: string }> = [
    { areanm: '도봉구', keyword: '다락원' },
];

/** '동작테니스장 공지'처럼 안내만 올린 행. */
const isNoticeRow = (court: SeoulService) => (court.SVCNM ?? '').trim().endsWith('공지');

function isExcludedSeoulApiCourt(court: SeoulService, courts: SeoulService[]): boolean {
    // 서울시가 시험용으로 올린 시설('테스트>어린이테스트'). 실제 코트인 '서울숲>서울숲 테니스장 테스트'가
    // 빠지지 않도록 이름이 '테스트'로 시작할 때만 뺀다.
    if ((court.PLACENM ?? '').trim().startsWith('테스트')) return true;
    // 그 시설의 다른 행이 없으면 시설이 통째로 사라지므로 남긴다.
    if (isNoticeRow(court)) {
        const facility = facilityIdentityOf(court);
        if (courts.some(other => !isNoticeRow(other) && facilityIdentityOf(other) === facility)) return true;
    }
    return SEOUL_API_EXCLUDED_COURTS.some(
        excluded =>
            court.AREANM === excluded.areanm &&
            ((court.PLACENM ?? '').includes(excluded.keyword) || (court.SVCNM ?? '').includes(excluded.keyword))
    );
}

/**
 * Independent entries that stand in for a Seoul-API (yeyak) facility while the
 * API has no rows for it. Once the API lists the facility again, the API rows win
 * and the independent entry is dropped so the facility is not shown twice.
 */
const INDEPENDENT_FALLBACK_FOR_SEOUL_API: ReadonlyArray<{ svcId: string; areanm: string; keyword: string }> = [
    { svcId: 'INDEP_SDM001', areanm: '서대문구', keyword: '현저' },
];

/** INDEP ids that can disappear once the Seoul API lists the facility again (keep out of the sitemap). */
export const INDEPENDENT_FALLBACK_IDS: ReadonlySet<string> = new Set(
    INDEPENDENT_FALLBACK_FOR_SEOUL_API.map(fallback => fallback.svcId)
);

function hasSeoulApiRowsFor(courts: SeoulService[], areanm: string, keyword: string): boolean {
    return courts.some(
        court =>
            !court.SVCID.startsWith('INDEP_') &&
            court.AREANM === areanm &&
            ((court.PLACENM ?? '').includes(keyword) || (court.SVCNM ?? '').includes(keyword))
    );
}

/**
 * Pure merge of Seoul API rows with the independent (non-Seoul-API) courts.
 *
 * INDEP_ rows already present in `courts` (e.g. from an in-memory cache or the
 * durable snapshot written before a data fix was deployed) are DROPPED and replaced
 * by the current static `independentCourts`, so fallback paths never serve stale
 * independent data. Scraped statuses are re-applied later by applyScrapedStatuses().
 */
export function mergeWithIndependentCourts(
    courts: SeoulService[],
    independentCourts: SeoulService[],
): SeoulService[] {
    const seoulRows = courts.filter(court => !court.SVCID.startsWith('INDEP_') && !isExcludedSeoulApiCourt(court, courts));
    const supersededIds = new Set(
        INDEPENDENT_FALLBACK_FOR_SEOUL_API
            .filter(fallback => hasSeoulApiRowsFor(seoulRows, fallback.areanm, fallback.keyword))
            .map(fallback => fallback.svcId)
    );
    const existingIds = new Set(seoulRows.map(court => court.SVCID));
    return [
        ...seoulRows,
        ...independentCourts.filter(court => !supersededIds.has(court.SVCID) && !existingIds.has(court.SVCID)),
    ];
}

function mergeIndependentCourts(courts: SeoulService[]): SeoulService[] {
    if (!INCLUDE_INDEPENDENT_COURTS) {
        return courts;
    }
    return mergeWithIndependentCourts(courts, getIndependentCourts());
}

/**
 * Facility-level operating hours that must OVERRIDE the Seoul API V_MIN/V_MAX.
 * The API's V_MIN/V_MAX is the time window of one reservation block (e.g. 삼청
 * 평일 주간 06:00-16:00), but the detail page and JSON-LD present it as the
 * facility's 운영시간. Enrichment hours only fill EMPTY values, so wrong non-empty
 * API hours need this table. Keyed by AREANM + raw PLACENM.trim().
 * `skipIfSvcnmIncludes`: rows whose SVCNM contains this keep the API hours
 * (e.g. 삼청 주말 회차 06:00-18:00 is already correct).
 * (2026-09-29 25개 구 감사 #95·#113)
 */
const FACILITY_HOURS_OVERRIDES: ReadonlyArray<{
    areanm: string;
    placenm: string;
    start: string;
    end: string;
    skipIfSvcnmIncludes?: string;
}> = [
    // 종로구시설관리공단 ijongno.co.kr/fmcs/59: 평일 06:00~21:00, 주말·공휴일 06:00~18:00
    { areanm: '종로구', placenm: '삼청테니스장', start: '06:00', end: '21:00', skipIfSvcnmIncludes: '주말' },
    // yeyak S230428115408736358 / S230425174848455942: 주말·공휴일만 개방 08:00~18:00 (API는 08:00/03:00~19:00)
    { areanm: '양천구', placenm: '서울에너지공사 목동 테니스장 1면', start: '08:00', end: '18:00' },
    { areanm: '양천구', placenm: '서울에너지공사 목동 테니스장 2면', start: '08:00', end: '18:00' },
];

function findHoursOverride(court: SeoulService): { start: string; end: string } | null {
    const place = (court.PLACENM ?? '').trim();
    const override = FACILITY_HOURS_OVERRIDES.find(
        o => o.areanm === court.AREANM && o.placenm === place
    );
    if (!override) return null;
    if (override.skipIfSvcnmIncludes && (court.SVCNM ?? '').includes(override.skipIfSvcnmIncludes)) {
        return null;
    }
    return { start: override.start, end: override.end };
}

/**
 * Detail text for Seoul API rows whose DTLCONT is EMPTY, keyed by SVCID. Only
 * fills an empty value, never replaces API text. (2026-09-29 25개 구 감사 #115)
 */
const EMPTY_DTLCONT_FALLBACKS: Readonly<Record<string, string>> = {
    // 손기정문화체육센터 테니스장: V_MIN/V_MAX 공란 → 보강 데이터 평일 07:00~22:00만 표시되므로 주말 시간 보완
    'XML-son12':
        '◎ 운영시간\r\n' +
        '- 평일 07:00~22:00 / 토·일·공휴일 07:00~20:00 (06:00~07:00은 프로그램 전용)\r\n' +
        '- 정기휴장: 신정, 설·추석 연휴 / 우천 시 미운영',
};

/**
 * Some Seoul API rows carry HTML-escaped query separators in SVCURL
 * (e.g. 손기정 XML-son12: '...?action=list&amp;facilities_type=T'), sometimes
 * double-escaped ('&amp;amp;'). Decode '&amp;' repeatedly so the link works.
 */
export function decodeUrlAmpEntities(url: string): string {
    let decoded = url;
    while (/&amp;/i.test(decoded)) {
        decoded = decoded.replace(/&amp;/gi, '&');
    }
    return decoded;
}

/**
 * Display normalization shared by EVERY return path (live API, in-memory cache,
 * durable snapshot, independent-only): hours overrides/enrichment, image
 * enrichment + https, SVCURL and SVCNM entity decoding, empty-DTLCONT fallbacks. Returns shallow copies so the static
 * independent-court objects are never mutated. Idempotent.
 */
export function normalizeCourts(courts: SeoulService[]): SeoulService[] {
    return courts.map(original => {
        const court = { ...original };

        const override = findHoursOverride(court);
        if (override) {
            court.V_MIN = override.start;
            court.V_MAX = override.end;
        } else if (!court.V_MIN && !court.V_MAX) {
            // Apply enrichment operating hours for courts with empty/missing V_MIN/V_MAX
            const hours = getEnrichmentOperatingHours(court.SVCNM, court.AREANM, court.PLACENM);
            if (hours) {
                court.V_MIN = hours.start;
                court.V_MAX = hours.end;
            }
        }

        if (!court.IMGURL) {
            const imageUrl = getEnrichmentImageUrl(court.SVCNM, court.AREANM, court.PLACENM);
            if (imageUrl) {
                court.IMGURL = imageUrl;
            }
        }
        if (court.IMGURL && court.IMGURL.startsWith('http://')) {
            court.IMGURL = court.IMGURL.replace('http://', 'https://');
        }
        if (court.SVCURL) {
            court.SVCURL = decodeUrlAmpEntities(court.SVCURL);
        }
        if (!court.DTLCONT?.trim() && EMPTY_DTLCONT_FALLBACKS[court.SVCID]) {
            court.DTLCONT = EMPTY_DTLCONT_FALLBACKS[court.SVCID];
        }
        court.SVCNM = cleanCourtName(court.SVCNM ?? '');
        return court;
    });
}

/** merge + normalize: the single pipeline every fetchTennisAvailability() result goes through. */
function prepareCourts(courts: SeoulService[]): SeoulService[] {
    return normalizeCourts(mergeIndependentCourts(courts));
}

function wait(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
}

export function getCachedTennisData(): TennisDataCache | null {
    return tennisDataCache && { ...tennisDataCache, data: resolveStatuses(tennisDataCache.data) };
}

function isCacheFresh(maxAgeMs: number): boolean {
    return !!tennisDataCache && (Date.now() - tennisDataCache.timestamp) < maxAgeMs;
}

/**
 * Raw HTTP GET using node:http — bypasses Next.js fetch patching
 * to avoid DYNAMIC_SERVER_USAGE errors during static generation.
 */
function httpGet(url: string, timeoutMs: number): Promise<string> {
    return new Promise((resolve, reject) => {
        const req = http.get(url, { timeout: timeoutMs, signal: AbortSignal.timeout(REQUEST_DEADLINE_MS) }, (res) => {
            if (res.statusCode && (res.statusCode < 200 || res.statusCode >= 300)) {
                res.resume();
                reject(new Error(`Seoul API HTTP ${res.statusCode}`));
                return;
            }
            const chunks: Buffer[] = [];
            res.on('data', (chunk: Buffer) => chunks.push(chunk));
            res.on('end', () => resolve(Buffer.concat(chunks).toString('utf-8')));
            res.on('error', reject);
        });
        req.on('timeout', () => { req.destroy(); reject(new Error('Seoul API request timed out')); });
        req.on('error', reject);
    });
}

/**
 * Service-role Supabase client for the durable snapshot cache. Returns null in
 * tests and when env is unconfigured so callers degrade gracefully.
 */
function getServiceRoleClient(timeoutMs: number) {
    if (process.env.NODE_ENV === 'test') return null;
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) return null;
    return createClient(url, key, { auth: { persistSession: false }, global: { fetch: fetchWithin(timeoutMs) } });
}

/**
 * Persist the last-good full court snapshot. Serves as a cross-instance fallback
 * when the Seoul API is down (survives cold starts / fresh deploys, unlike the
 * per-instance in-memory cache). Best-effort: never throws into the caller.
 */
let lastSnapshotAt = 0;

async function persistSnapshot(courts: SeoulService[]): Promise<void> {
    // 알림 확인이 10분마다 새로 받아도 큰 행을 매번 다시 쓰지 않는다.
    if (Date.now() - lastSnapshotAt < CACHE_TTL_MS) return;
    // `next build` runs several workers that each fetch the list, and all of them would upsert the
    // same large row at once. That stalled the production DB on 2026-12-30. Runtime writes it soon after.
    if (isBuildPhase()) return;
    try {
        const client = getServiceRoleClient(SNAPSHOT_TIMEOUT_MS);
        if (!client) return;
        const { error } = await client
            .from('tennis_snapshot_cache')
            .upsert(
                { id: true, snapshot: courts, court_count: courts.length, updated_at: new Date().toISOString() },
                { onConflict: 'id' },
            );
        if (error) console.error('Failed to persist tennis snapshot:', error.message);
        else lastSnapshotAt = Date.now();
    } catch (error) {
        console.error('Unexpected error persisting tennis snapshot:', error);
    }
}

/** Read the last-good durable snapshot + its age. Returns null if absent/unconfigured. */
async function readSnapshot(timeoutMs = SNAPSHOT_TIMEOUT_MS): Promise<TennisDataCache | null> {
    try {
        const client = getServiceRoleClient(timeoutMs);
        if (!client) return null;
        const { data, error } = await client
            .from('tennis_snapshot_cache')
            .select('snapshot, updated_at')
            .eq('id', true)
            .maybeSingle();
        if (error || !data?.snapshot) return null;
        const snapshot = data.snapshot as SeoulService[];
        if (!Array.isArray(snapshot) || snapshot.length === 0) return null;
        const parsed = data.updated_at ? Date.parse(data.updated_at) : Number.NaN;
        return { data: snapshot, timestamp: Number.isNaN(parsed) ? Date.now() : parsed };
    } catch (error) {
        console.error('Unexpected error reading tennis snapshot:', error);
        return null;
    }
}

export interface StatusConfirmation {
    previous: ReadonlyMap<string, string>;
    watch: (courts: SeoulService[]) => ReadonlySet<string>;
}

/**
 * 상태는 돌려줄 때마다 지금 시각의 접수 기간에 맞춘다. 캐시와 DB에는 받은 그대로 둔다.
 * @param maxAgeMs 이보다 오래된 메모리 캐시는 쓰지 않는다. 알림 확인처럼 더 새로운 상태가 필요할 때만 줄인다.
 * @param confirm 주면 새로 열린 코트와 watch가 고른 코트의 상태를 공식 페이지에서 확인한다. 느리므로 알림 확인만 쓴다.
 */
export async function fetchTennisAvailability(maxAgeMs: number = CACHE_TTL_MS, confirm?: StatusConfirmation): Promise<SeoulService[]> {
    // 더 새로운 상태가 필요한 호출은 예전 목록으로는 할 일이 없다.
    return serve(await loadWithReceptionStatuses(maxAgeMs, maxAgeMs < CACHE_TTL_MS, confirm));
}

async function loadWithReceptionStatuses(maxAgeMs: number, waitForNewest: boolean, confirm?: StatusConfirmation): Promise<LoadedCourts> {
    const { courts, meta } = await (isBuildPhase() ? sharedBuildCourts() : loadLatestCourts(maxAgeMs, waitForNewest));
    if (confirm) {
        if (!meta.isStale && !meta.isPartial) await confirmOpenedCourts(courts, confirm.previous, confirm.watch(courts));
    } else if (!meta.isPartial) {
        await restoreStatuses(courts, readSavedStatuses);
    }
    return { courts: resolveStatuses(courts), meta };
}

/** 지난 알림 확인이 저장한 서울시 코트의 상태 */
async function readSavedStatuses(sinceIso: string): Promise<SavedStatusRow[]> {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !key) return [];
    const { data, error } = await createClient(url, key, { global: { fetch: fetchWithin(OPTIONAL_READ_MS) } })
        .from('court_status_cache')
        .select('svc_id, status, updated_at')
        .like('svc_id', 'S%')
        .gte('updated_at', sinceIso);
    if (error) throw error;
    return data ?? [];
}

const isBuildPhase = () => process.env.NEXT_PHASE === 'phase-production-build';
let buildLoad: Promise<LoadedCourts> | null = null;

/**
 * 빌드는 화면 50여 개를 저장하는데, 불완전할 때 대신 보여줄 이전 화면이 없다. 그래서 일부가 빠진 목록이 오면
 * DB에 저장해 둔 온전한 목록을 쓴다. 한 번만 받아 모든 화면이 함께 쓰므로 서울시 장애 때도 빌드가 늦어지지 않는다.
 */
async function loadCourtsForBuild(): Promise<LoadedCourts> {
    const latest = await loadLatestCourts(CACHE_TTL_MS, true);
    const snapshot = latest.meta.isPartial ? await readSnapshot() : null;
    if (!snapshot) return latest;
    console.warn('Build: Seoul API data is incomplete, using the last-good durable snapshot');
    return loadedOlder(snapshot);
}

const sharedBuildCourts = () => (buildLoad ??= loadCourtsForBuild());

/** 서울시가 답하지 않을 때 대신 보여줄 예전 목록. 새 목록을 받으면 비운다. */
let olderList: TennisDataCache | null = null;
let failedAt = 0;

const loadedOlder = ({ data, timestamp, isPartial }: TennisDataCache) => loaded(prepareCourts(data), timestamp, true, isPartial);

/**
 * 메모리의 목록과 DB에 저장한 목록 중 더 새로운 것. 다른 라우트의 모듈이 더 새로운 목록을 저장했을 수 있어
 * 메모리에 있어도 DB를 본다.
 */
async function findOlderList(): Promise<TennisDataCache | null> {
    const inMemory = tennisDataCache ?? olderList;
    const snapshot = await readSnapshot(inMemory ? OPTIONAL_READ_MS : SNAPSHOT_TIMEOUT_MS);
    return [inMemory, snapshot, olderList].reduce((best, list) => (list && (!best || list.timestamp > best.timestamp) ? list : best), null);
}

interface SeoulLoad {
    /** 재시도까지 마친 결과 */
    done: Promise<LoadedCourts>;
    /** 처음 실패해 예전 목록을 찾은 때. 예전 목록이 없으면 끝나지 않는다. */
    fellBack: Promise<void>;
}

let inFlight: SeoulLoad | null = null;

function startLoad(): SeoulLoad {
    let onFallback = () => {};
    const fellBack = new Promise<void>(resolve => { onFallback = resolve; });
    const done = loadFromSeoul(onFallback).finally(() => { inFlight = null; });
    done.catch(() => {}); // 모두 예전 목록을 받아 기다리는 요청이 없을 수 있다.
    return { done, fellBack };
}

/**
 * 서울시에는 한 번에 하나만 묻고 모두 그 답을 함께 쓴다. 실패하면 예전 목록을 바로 돌려주고 재시도는 뒤에서 잇는다.
 * 예전 목록이 없거나 waitForNewest이면 재시도가 끝날 때까지 기다린다.
 */
async function loadLatestCourts(maxAgeMs: number, waitForNewest: boolean): Promise<LoadedCourts> {
    if (isCacheFresh(maxAgeMs)) {
        const { data, timestamp, isPartial } = tennisDataCache!;
        return loaded(data, timestamp, false, isPartial);
    }

    if (!API_KEY) {
        console.error('SEOUL_OPEN_DATA_KEY is missing');
        return loadedIndependentOnly();
    }

    const older = olderList;
    if (older && !waitForNewest && (inFlight || Date.now() - failedAt < RETRY_AFTER_FAILURE_MS)) return loadedOlder(older);

    const { done, fellBack } = (inFlight ??= startLoad());
    if (waitForNewest) return done;
    const latest = await Promise.race([done, fellBack, ...(older ? [wait(RETRY_PATIENCE_MS)] : [])]);
    if (latest) return latest;
    const fallback = olderList ?? older;
    return fallback ? loadedOlder(fallback) : done;
}

function loadedIndependentOnly(): LoadedCourts {
    return loaded(INCLUDE_INDEPENDENT_COURTS ? normalizeCourts(getIndependentCourts()) : [], Date.now(), true, true);
}

async function loadFromSeoul(onFallback: () => void): Promise<LoadedCourts> {
    let lastError: unknown;

    for (let retryCount = 0; retryCount <= MAX_RETRIES; retryCount++) {
        try {
            const latest = await requestCourts();
            olderList = null;
            return latest;
        } catch (error) {
            lastError = error;
            console.error(`Seoul API attempt ${retryCount + 1} failed:`, error);
            if (retryCount === 0 || !olderList) olderList = await findOlderList();
            failedAt = Date.now();
            if (olderList) onFallback();

            if (retryCount < MAX_RETRIES) {
                await wait(RETRY_DELAYS_MS[retryCount]);
            }
        }
    }

    if (olderList) {
        console.warn('Serving an older court list after Seoul API failures');
        return loadedOlder(olderList);
    }

    console.error('Seoul API failed with no durable fallback. Returning independent courts only:', lastError);
    return loadedIndependentOnly();
}

/** 서울시에서 목록을 한 번 받아 메모리와 DB에 저장한다. */
async function requestCourts(): Promise<LoadedCourts> {
    const firstUrl = `${BASE_URL}/${API_KEY}/json/ListPublicReservationSport/1/${PAGE_SIZE}/`;
    const text = await httpGet(firstUrl, REQUEST_TIMEOUT_MS);

    let data: SeoulApiResponse;
    try {
        data = JSON.parse(text);
    } catch {
        // 서울시 오류 응답에는 요청 주소가 들어 있어 API 키가 로그에 남는다.
        throw new Error(`Seoul API returned non-JSON response: ${text.replaceAll(API_KEY!, '***').slice(0, 200)}`);
    }

    if (!data.ListPublicReservationSport) {
        throw new Error('Seoul API response missing ListPublicReservationSport (possible error code or maintenance)');
    }

    const totalCount = data.ListPublicReservationSport.list_total_count;
    const allServices = [...data.ListPublicReservationSport.row];
    let isPartial = false;

    if (totalCount > PAGE_SIZE) {
        const cappedTotal = Math.min(totalCount, MAX_FETCHABLE_ROWS);
        const pagePromises: Promise<string>[] = [];

        for (let start = PAGE_SIZE + 1; start <= cappedTotal; start += PAGE_SIZE) {
            const end = Math.min(start + PAGE_SIZE - 1, cappedTotal);
            const pageUrl = `${BASE_URL}/${API_KEY}/json/ListPublicReservationSport/${start}/${end}/`;
            pagePromises.push(httpGet(pageUrl, REQUEST_TIMEOUT_MS));
        }

        const results = await Promise.allSettled(pagePromises);

        for (const result of results) {
            if (result.status === 'fulfilled') {
                try {
                    const pageData: SeoulApiResponse = JSON.parse(result.value);
                    if (pageData.ListPublicReservationSport?.row) {
                        allServices.push(...pageData.ListPublicReservationSport.row);
                    } else {
                        isPartial = true;
                        console.warn('Seoul API: additional page missing rows');
                    }
                } catch {
                    isPartial = true;
                    console.warn('Seoul API: failed to parse additional page');
                }
            } else {
                isPartial = true;
                console.warn('Seoul API: additional page fetch failed:', result.reason);
            }
        }
    }

    const tennisServices = allServices.filter(svc =>
        (svc.MINCLASSNM === '테니스장' || svc.SVCNM.includes('테니스')) &&
        SEOUL_DISTRICTS.includes(svc.AREANM)
    );

    const allCourts = prepareCourts(tennisServices);

    // 새 데이터를 일찍 요청한 호출이 불완전한 응답을 받았다. 아직 유효한 온전한 목록을
    // 덮어쓰지 않고, 받은 행은 그 호출에만 돌려준다.
    const isDegraded = isPartial || tennisServices.length < SNAPSHOT_MIN_SEOUL_COURTS;
    if (isDegraded && isCacheFresh(CACHE_TTL_MS) && !tennisDataCache!.isPartial) {
        return loaded(allCourts, Date.now(), false, true);
    }

    tennisDataCache = {
        data: allCourts,
        timestamp: Date.now(),
        isPartial: isDegraded,
    };

    // Persist a durable cross-instance snapshot — ONLY when the Seoul API
    // returned a healthy set, so a degraded response never overwrites a good one.
    // A partial response (some pages failed) is also never persisted.
    // 저장이 늦어도 답을 미루지 않는다. 실패는 persistSnapshot이 기록한다.
    if (!isDegraded) void persistSnapshot(allCourts);

    return loaded(allCourts, tennisDataCache.timestamp, false, isDegraded);
}

type CachedIndependentStatusRow = {
    svc_id: string;
    status: string;
    updated_at: string;
};

/**
 * Apply scraped statuses from court_status_cache to independent courts.
 * Gracefully returns original services if Supabase is unavailable.
 */
export async function applyScrapedStatuses(services: SeoulService[]): Promise<SeoulService[]> {
    try {
        if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
            return services;
        }

        // 수집한 상태는 그날 자리만 뜻하므로 자정이 지나면 어제 것은 쓰지 않는다.
        const todayStart = parseKST(getKSTDateString()).getTime();
        const validSinceIso = new Date(Math.max(Date.now() - 2 * 60 * 60 * 1000, todayStart)).toISOString();
        const supabase = createClient(
            process.env.NEXT_PUBLIC_SUPABASE_URL,
            process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
            { global: { fetch: fetchWithin(OPTIONAL_READ_MS) } },
        );

        const { data, error } = await supabase
            .from('court_status_cache')
            .select('svc_id, status, updated_at')
            .like('svc_id', 'INDEP_%')
            .gte('updated_at', validSinceIso);

        if (error) {
            console.error('Failed to read scraped external statuses:', error);
            return services;
        }

        const rows = (data ?? []) as CachedIndependentStatusRow[];
        if (rows.length === 0) {
            return services;
        }

        const statusMap = new Map(rows.map((row) => [row.svc_id, row.status]));

        return services.map((service) => {
            const cachedStatus = statusMap.get(service.SVCID);
            // 수집기는 휴장을 모르고 '외부예약'을 저장하므로, 예고된 휴장을 덮지 않는다.
            if (!cachedStatus || service.SVCSTATNM === TEMPORARY_CLOSURE_STATUS) {
                return service;
            }

            return {
                ...service,
                SVCSTATNM: cachedStatus,
            };
        });
    } catch (error) {
        console.error('Unexpected scraped status apply error:', error);
        return services;
    }
}

/**
 * Fetch tennis courts with scraped statuses applied.
 * Use this instead of fetchTennisAvailability() for all server components
 * and API routes that need accurate independent court statuses.
 * @param waitForNewest 서울시가 한 번 실패해도 예전 목록을 바로 받지 않고 재시도까지 기다린다.
 *   기다리는 방문자가 없고 결과를 저장하는 예약 작업에 쓴다. 30분 안의 목록은 그대로 쓴다.
 */
export async function fetchTennisDataWithStatuses({ waitForNewest = false } = {}): Promise<SeoulService[]> {
    return serve(await loadWithStatuses(waitForNewest));
}

async function loadWithStatuses(waitForNewest: boolean): Promise<LoadedCourts> {
    const { courts, meta } = await loadWithReceptionStatuses(CACHE_TTL_MS, waitForNewest);
    return { courts: await applyScrapedStatuses(courts), meta };
}

/**
 * 저장되는 페이지(revalidate)용. 일부가 빠진 목록이면 오류를 던져 페이지를 새로 저장하지 않는다.
 * 그러면 Next.js가 이전에 저장한 온전한 페이지를 계속 보여주고 잠시 뒤 다시 시도한다.
 * 빌드와 개발 환경에는 이전 페이지가 없으므로 받은 목록을 그대로 쓴다(빌드는 loadCourtsForBuild 참고).
 * 저장한 목록이 몇 시간 남으므로 예전 목록은 재시도까지 모두 실패했을 때만 쓴다.
 */
export async function fetchCourtsForSavedPage(): Promise<{ courts: SeoulService[]; updatedAt: string }> {
    const latest = await loadWithStatuses(true);
    const { lastUpdatedAt, isPartial } = latest.meta;
    const courts = serve(latest);
    if (isPartial && process.env.NODE_ENV === 'production' && !isBuildPhase()) {
        throw new Error('Saved page not regenerated: Seoul API data is incomplete');
    }
    return { courts, updatedAt: lastUpdatedAt };
}
