import { getKSTComponents } from '@/lib/date';

const API_KEY = process.env.AIRKOREA_API_KEY;
const BASE_URL = 'https://apis.data.go.kr/B552584/UlfptcaAlarmInqireSvc';
const REQUEST_TIMEOUT_MS = 8_000;
const CACHE_TTL_MS = 30 * 60 * 1000;
/** 실패한 조회는 이 시간 동안 다시 부르지 않는다. 방문자마다 시간 제한까지 기다리지 않게 한다. */
const RETRY_AFTER_MS = 60 * 1000;
/** 조회가 계속 실패하면 이 시간까지만 마지막 결과를 쓴다. 이미 해제된 경보가 계속 보이지 않게 한다. */
const MAX_STALE_MS = 3 * 60 * 60 * 1000;

export interface DustAlertItem {
  sn: number;
  dataDate: string;          // 발령일 (e.g. "2026-02-13")
  districtName: string;      // 지역명 (e.g. "서울")
  moveName: string;          // 권역명 (e.g. "서울권역")
  itemCode: 'PM10' | 'PM25'; // 미세먼지 / 초미세먼지
  issueGbn: '주의보' | '경보'; // 경보단계
  issueDate: string;         // 발령 날짜
  issueTime: string;         // 발령 시간 (e.g. "13:00")
  issueVal: number;          // 발령 농도 (μg/m³)
  clearDate: string | null;  // 해제 날짜 (발령 중이면 "--" 또는 null)
  clearTime: string | null;  // 해제 시간
  clearVal: number | null;   // 해제 농도 (μg/m³)
}

export interface SeoulDustAlertStatus {
  hasAlert: boolean;
  alerts: DustAlertItem[];
  highestLevel: '경보' | '주의보' | null;
  highestItemCode: 'PM10' | 'PM25' | null;
  highestValue: number | null;
  updatedAt: string;
}

interface AirKoreaApiItem {
  sn: string;
  dataDate: string;
  districtName: string;
  moveName: string;
  itemCode: string;
  issueGbn: string;
  issueDate: string;
  issueTime: string;
  issueVal: string;
  clearDate: string;
  clearTime: string;
  clearVal: string | null;
}

interface AirKoreaApiResponse {
  response: {
    header: {
      resultCode: string;
      resultMsg: string;
    };
    body: {
      totalCount: number;
      items: AirKoreaApiItem[];
      pageNo: number;
      numOfRows: number;
    };
  };
}

function isAlertActive(item: AirKoreaApiItem): boolean {
  return !item.clearDate || item.clearDate === '--' || item.clearDate.trim() === '';
}

function isSeoulRelated(item: AirKoreaApiItem): boolean {
  return item.districtName === '서울';
}

function parseApiItem(raw: AirKoreaApiItem): DustAlertItem {
  return {
    sn: Number.parseInt(raw.sn, 10),
    dataDate: raw.dataDate,
    districtName: raw.districtName,
    moveName: raw.moveName,
    itemCode: raw.itemCode as DustAlertItem['itemCode'],
    issueGbn: raw.issueGbn as DustAlertItem['issueGbn'],
    issueDate: raw.issueDate,
    issueTime: raw.issueTime,
    issueVal: Number.parseInt(raw.issueVal, 10),
    clearDate: (!raw.clearDate || raw.clearDate === '--') ? null : raw.clearDate,
    clearTime: (!raw.clearTime || raw.clearTime === ':00') ? null : raw.clearTime,
    clearVal: raw.clearVal ? Number.parseInt(raw.clearVal, 10) : null,
  };
}

function buildAlertStatus(alerts: DustAlertItem[], updatedAt: string): SeoulDustAlertStatus {
  if (alerts.length === 0) {
    return {
      hasAlert: false,
      alerts: [],
      highestLevel: null,
      highestItemCode: null,
      highestValue: null,
      updatedAt,
    };
  }

  const hasGyeongbo = alerts.some(a => a.issueGbn === '경보');
  const highestLevel = hasGyeongbo ? '경보' : '주의보';

  const highestAlerts = alerts.filter(a => a.issueGbn === highestLevel);
  const highest = highestAlerts.reduce((max, a) =>
    a.issueVal > max.issueVal ? a : max
  , highestAlerts[0]);

  return {
    hasAlert: true,
    alerts,
    highestLevel,
    highestItemCode: highest.itemCode,
    highestValue: highest.issueVal,
    updatedAt,
  };
}

async function fetchAlarms(year: number): Promise<AirKoreaApiItem[]> {
  const url = `${BASE_URL}/getUlfptcaAlarmInfo?serviceKey=${encodeURIComponent(API_KEY ?? '')}&returnType=json&numOfRows=100&pageNo=1&year=${year}`;
  const res = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });

  if (!res.ok) {
    throw new Error(`AirKorea API HTTP ${res.status}`);
  }

  const json: AirKoreaApiResponse = await res.json();

  if (json.response.header.resultCode !== '00') {
    throw new Error(`AirKorea API error: ${json.response.header.resultCode} - ${json.response.header.resultMsg}`);
  }

  return json.response.body.items || [];
}

/** 발령 연도 하나의 조회 상태. 연도마다 따로 기억해 실패한 쪽만 다시 부른다. */
interface YearLookup {
  items: AirKoreaApiItem[];
  receivedAt: number;
  nextAt: number;
  error?: unknown;
  pending?: Promise<void>;
}

const lookups = new Map<number, YearLookup>();

async function lookUpYear(year: number): Promise<YearLookup> {
  const lookup = lookups.get(year) ?? { items: [], receivedAt: 0, nextAt: 0 };
  lookups.set(year, lookup);
  if (Date.now() < lookup.nextAt) return lookup;

  lookup.pending ??= fetchAlarms(year)
    .then((items) => {
      lookup.items = items;
      lookup.receivedAt = Date.now();
      lookup.nextAt = lookup.receivedAt + CACHE_TTL_MS;
    })
    .catch((error) => {
      console.error(`AirKorea dust alert lookup for ${year} failed:`, error);
      lookup.error = error;
      lookup.nextAt = Date.now() + RETRY_AFTER_MS;
    })
    .finally(() => {
      lookup.pending = undefined;
    });
  await lookup.pending;
  return lookup;
}

export async function getSeoulDustAlertStatus(): Promise<SeoulDustAlertStatus> {
  if (!API_KEY) {
    throw new Error('AIRKOREA_API_KEY is missing');
  }

  // 발령 연도별로 조회되므로, 새해 첫 이틀은 작년 말에 발령돼 아직 유효한 경보도 함께 조회한다.
  const { year, month, day } = getKSTComponents();
  const years = month === 1 && day <= 2 ? [year, year - 1] : [year];

  const results = await Promise.all(years.map(lookUpYear));
  const isUsable = (lookup: YearLookup) => Date.now() - lookup.receivedAt <= MAX_STALE_MS;
  const usable = results.filter(isUsable);
  const activeSeoulAlerts = usable
    .flatMap((lookup) => lookup.items)
    .filter(item => isAlertActive(item) && isSeoulRelated(item))
    .map(parseApiItem);

  // 찾은 경보는 바로 알리고, '경보 없음'은 모든 연도를 확인했을 때만 답한다.
  const missing = results.find((lookup) => !isUsable(lookup));
  if (missing && activeSeoulAlerts.length === 0) throw missing.error;

  return buildAlertStatus(activeSeoulAlerts, new Date(Math.min(...usable.map((lookup) => lookup.receivedAt))).toISOString());
}
