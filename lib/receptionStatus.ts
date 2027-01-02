import { parseKST } from '@/lib/date';
import type { SeoulService } from '@/lib/seoulApi';

/**
 * 서울시 공개 자료의 상태값은 하루 두 번(08시 반쯤, 저녁)만 바뀐다(2026-12-31 측정). 그 사이에 접수가 시작되거나
 * 끝나면 상태가 틀리므로 접수 기간으로 바로잡는다. 자리가 찼는지는 기간만으로 알 수 없어, 막 시작됐거나 새로
 * 열렸다고 나온 코트는 공식 예약 페이지에서 확인한다(10분마다 도는 check-alerts). 접수 기간인 나머지 코트도 조금씩
 * 돌아가며 확인해 1시간쯤이면 한 바퀴를 돈다.
 */
const DAY_MS = 24 * 60 * 60 * 1000;
const PAGE_URL = 'https://yeyak.seoul.go.kr/web/reservation/selectReservView.do?rsv_svc_id=';
const PAGE_TIMEOUT_MS = 5_000;
const PAGES_AT_ONCE = 4;
// 한 번 실행에서 페이지를 읽는 시간. check-alerts는 90초 안에 끝나야 한다.
const READ_BUDGET_MS = 40_000;
// 급하지 않은 코트는 한 번 실행에서 이만큼만 읽는다. 서울시 사이트에 부담을 주지 않기 위한 한도다.
const ROTATION_PER_RUN = 36;
// 한 코트가, 또는 사이트 전체가 이만큼 연속으로 실패하면 페이지 대신 서울시 자료를 따른다.
const GIVE_UP_AFTER = 6;
// 실패가 이어질 때, 이보다 오래전에 정한 상태는 버린다. 그사이 서울시 자료가 적어도 한 번은 갱신됐다.
const READING_MAX_AGE_MS = 14 * 60 * 60 * 1000;
// 이만큼 연속으로 실패한 코트는 맨 뒤에서 읽어 다른 코트의 확인을 막지 않게 한다.
const FAILING_AFTER = 3;
// 다시 시작된 뒤 DB에서 되살리는 상태의 나이 한도. 알림 확인이 쉬는 밤(22:52~06:02)을 넘긴다.
const RESTORE_MAX_AGE_MS = 8 * 60 * 60 * 1000;

export interface OfficialReading {
  status: string;
  /** 읽은 시각(ms) */
  at: number;
}

interface CheckedCourt {
  /** 보여줄 상태. 아직 알 수 없으면 없다. */
  status?: string;
  /** status를 정했을 때의 서울시 자료 값. 지금 자료와 다르면 다시 읽어야 한다. */
  feed: string;
  /** status를 정한 시각(ms) */
  setAt: number;
  /** 페이지에서 읽은 상태인지. 이전 실행의 상태나 서울시 자료로 채웠으면 false. */
  isRead: boolean;
  attemptedAt: number;
  failures: number;
}

interface RestoredStatus {
  status: string;
  /** 되살릴 때의 서울시 자료 값. 자료가 바뀌면 되살린 상태를 쓰지 않는다. */
  feed: string;
  /** DB에 저장된 시각(ms) */
  at: number;
}

interface SharedState {
  courts: Map<string, CheckedCourt>;
  readings: Map<string, OfficialReading>;
  failedRuns: number;
  /** 다시 시작된 뒤 첫 확인 전까지만 쓰는, 지난 확인 때 저장한 상태 */
  restored?: Map<string, RestoredStatus>;
  restoring?: Promise<void>;
  /** 이 프로세스에서 확인을 시작했는지. 그 뒤로는 되살린 상태를 쓰지 않는다. */
  hasConfirmed?: boolean;
}

// 라우트마다 모듈이 따로 실릴 수 있어 프로세스 전체에서 함께 쓴다. 서버는 한 대다.
const store = globalThis as typeof globalThis & { __officialStatuses?: SharedState };
const state: SharedState = (store.__officialStatuses ??= { courts: new Map(), readings: new Map(), failedRuns: 0 });

function official({ SVCID, SVCSTATNM }: SeoulService, now: number): string | undefined {
  if (state.hasConfirmed) return state.courts.get(SVCID)?.status;
  const saved = state.restored?.get(SVCID);
  return saved && saved.feed === SVCSTATNM && now - saved.at < RESTORE_MAX_AGE_MS ? saved.status : undefined;
}

const toMs = (value: string | undefined) => (value ? parseKST(value).getTime() : NaN);

/** 접수가 끝나는 시각(ms). 알 수 없으면 NaN. */
export function receptionEndMs(court: Pick<SeoulService, 'SVCID' | 'RCPTENDDT'>): number {
  // 외부 기관이 연계한 행(XML-…)은 시각 없이 날짜만 온다. 서울시 행의 00:00은 실제 마감 시각이다.
  const isDateOnly = !court.SVCID.startsWith('S') && /[ T]00:00(:00)?(\.0+)?$/.test(court.RCPTENDDT);
  return toMs(court.RCPTENDDT) + (isDateOnly ? DAY_MS : 0);
}

const hasEnded = (court: SeoulService, now: number) => now >= receptionEndMs(court);

const isOpenedSinceUpdate = (court: SeoulService, now: number) =>
  court.SVCSTATNM === '안내중' && now >= toMs(court.RCPTBGNDT) && !hasEnded(court, now);

const isInReception = (court: SeoulService) => court.SVCSTATNM === '접수중' || court.SVCSTATNM === '예약마감';

function currentStatus(court: SeoulService, now: number): string {
  if (['접수중', '예약마감', '안내중'].includes(court.SVCSTATNM) && hasEnded(court, now)) return '접수종료';
  if (isOpenedSinceUpdate(court, now)) return official(court, now) ?? '접수중';
  if (isInReception(court)) return official(court, now) ?? court.SVCSTATNM;
  return court.SVCSTATNM;
}

/** 지금 시각에 맞는 상태로 바꾼 목록. 원본 행은 바꾸지 않는다. */
export function resolveStatuses(courts: SeoulService[]): SeoulService[] {
  const now = Date.now();
  let changed = false;
  const resolved = courts.map((court) => {
    const status = currentStatus(court, now);
    if (status === court.SVCSTATNM) return court;
    changed = true;
    return { ...court, SVCSTATNM: status };
  });
  return changed ? resolved : courts;
}

export interface SavedStatusRow {
  svc_id: string;
  status: string;
  updated_at: string;
}

/**
 * 서버가 다시 시작되면 확인해 둔 상태가 사라진다. 첫 확인 전까지 지난 확인 때 저장한 상태를 쓰도록 한 번만 읽는다.
 * @param courts 서울시 자료를 받은 그대로의 온전한 목록
 * @param read 이 시각(ISO) 뒤에 저장된 상태를 읽는다. 실패하면 서울시 자료를 그대로 쓴다.
 */
export async function restoreStatuses(courts: SeoulService[], read: (sinceIso: string) => Promise<SavedStatusRow[]>): Promise<void> {
  if (state.hasConfirmed) return;
  await (state.restoring ??= (async () => {
    try {
      const feeds = new Map(courts.map((court) => [court.SVCID, court.SVCSTATNM]));
      const restored = new Map<string, RestoredStatus>();
      for (const { svc_id, status, updated_at } of await read(new Date(Date.now() - RESTORE_MAX_AGE_MS).toISOString())) {
        const feed = feeds.get(svc_id);
        // 안내중은 그사이 접수가 시작됐을 수 있어 되살리지 않는다.
        if (feed && status !== '안내중') restored.set(svc_id, { status, feed, at: Date.parse(updated_at) });
      }
      state.restored = restored;
    } catch (error) {
      console.error('Failed to restore confirmed statuses:', error);
    }
  })());
}

const PAGE_STATUSES: Record<string, string> = {
  안내중: '안내중', 접수중: '접수중', 예약마감: '예약마감', 접수종료: '접수종료', '예약 일시정지': '예약일시중지',
};

/** 공식 페이지에서 마지막으로 실제로 읽은 상태. courts와 달리 이전 상태로 채운 값은 들어 있지 않다. */
export const lastOfficialReading = (svcId: string): OfficialReading | undefined => state.readings.get(svcId);

export async function readOfficialStatus(svcId: string): Promise<string> {
  const res = await fetch(PAGE_URL + encodeURIComponent(svcId), { cache: 'no-store', signal: AbortSignal.timeout(PAGE_TIMEOUT_MS) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const badge = (await res.text()).match(/class="common-badge common-badge--\w+ common-badge--md"\s*>\s*([^<]+?)\s*</)?.[1];
  const status = badge && PAGE_STATUSES[badge];
  if (!status) throw new Error('status badge not found');
  state.readings.set(svcId, { status, at: Date.now() });
  return status;
}

/**
 * 막 시작됐거나, 이전에는 열려 있지 않았거나, 회원이 빈자리를 기다리는 코트의 상태를 공식 페이지에서 읽어 둔다.
 * 접수 기간인 나머지 코트는 그다음에 일부만 돌아가며 읽는다. 읽지 못하면 이전 상태를 지킨다.
 * @param courts 서울시 자료를 받은 그대로의 온전한 목록
 * @param previous 지난 확인 때의 상태. 비어 있으면 새로 열렸는지 비교하지 않는다.
 * @param watched 회원이 알림을 켠 코트의 SVCID
 */
export async function confirmOpenedCourts(courts: SeoulService[], previous: ReadonlyMap<string, string>, watched: ReadonlySet<string> = new Set()): Promise<void> {
  const now = Date.now();
  const checked = courts.filter((court) => court.SVCID.startsWith('S') && !hasEnded(court, now) && (isInReception(court) || isOpenedSinceUpdate(court, now)));
  const ids = new Set(checked.map((court) => court.SVCID));
  state.hasConfirmed = true;
  state.restored = undefined;
  for (const id of state.courts.keys()) if (!ids.has(id)) state.courts.delete(id);
  for (const [id, { at }] of state.readings) if (now - at >= DAY_MS) state.readings.delete(id);
  if (checked.length === 0) {
    state.failedRuns = 0;
    return;
  }

  const urgent: CheckedCourt[] = [];
  const others: CheckedCourt[] = [];
  const idOf = new Map<CheckedCourt, string>();
  const feedOf = new Map<CheckedCourt, string>();
  for (const { SVCID, SVCSTATNM: feed } of checked) {
    const known = previous.get(SVCID);
    let court = state.courts.get(SVCID);
    if (!court) {
      // 이전 상태로 채운다. 서버가 다시 시작된 뒤 페이지를 읽지 못해도 상태가 바뀐 것으로 보고 알리지 않는다.
      court = { status: known === '안내중' ? undefined : known, feed, setAt: now, isRead: false, attemptedAt: 0, failures: 0 };
      state.courts.set(SVCID, court);
    }
    // 안내중은 접수가 시작되기 전의 값이라, 페이지를 못 읽어도 대신 따를 수 없다.
    const gaveUp = state.failedRuns >= GIVE_UP_AFTER || court.failures >= GIVE_UP_AFTER;
    if (gaveUp && feed !== '안내중' && (court.feed !== feed || court.status === '안내중' || now - court.setAt >= READING_MAX_AGE_MS)) {
      Object.assign(court, { status: feed, feed, setAt: now, isRead: false });
    }
    const isUnconfirmedOpening = feed === '접수중' && previous.size > 0 && known !== '접수중' && !court.isRead;
    const isUrgent = feed === '안내중' || watched.has(SVCID) || court.feed !== feed || isUnconfirmedOpening;
    (isUrgent ? urgent : others).push(court);
    idOf.set(court, SVCID);
    feedOf.set(court, feed);
  }

  // 오래 확인하지 않은 코트부터 읽는다. 실패한 시도도 센다.
  const oldestFirst = (a: CheckedCourt, b: CheckedCourt) => a.attemptedAt - b.attemptedAt;
  const isFailing = (court: CheckedCourt) => court.failures >= FAILING_AFTER;
  urgent.sort(oldestFirst);
  const queue = [
    ...urgent.filter((court) => !isFailing(court)),
    ...others.sort(oldestFirst).slice(0, ROTATION_PER_RUN),
    ...urgent.filter(isFailing),
  ];
  let read = 0;
  let next = 0;
  let reason = '';
  while (next < queue.length && Date.now() - now < READ_BUDGET_MS) {
    const batch = queue.slice(next, next + PAGES_AT_ONCE);
    const results = await Promise.allSettled(batch.map((court) => readOfficialStatus(idOf.get(court)!)));
    let batchRead = 0;
    results.forEach((result, j) => {
      const court = batch[j];
      court.attemptedAt = Date.now();
      if (result.status === 'fulfilled') {
        Object.assign(court, { status: result.value, feed: feedOf.get(court), setAt: Date.now(), isRead: true, failures: 0 });
        batchRead++;
      } else {
        court.failures++;
        reason = String(result.reason);
      }
    });
    read += batchRead;
    if (batchRead === 0) break; // 사이트 장애로 보고 다음 실행에서 다시 시도한다.
    next += PAGES_AT_ONCE;
  }
  // 페이지는 읽히는데 차례가 오지 않은 코트는 확인할 때까지 열렸다고 하지 않는다.
  if (read > 0) {
    const waiting = new Set(queue.slice(next));
    for (const court of urgent) {
      if (waiting.has(court) && !court.status && feedOf.get(court) !== '예약마감') court.status = '안내중';
    }
  }
  state.failedRuns = read > 0 ? 0 : state.failedRuns + 1;
  // deploy/check-health.sh가 이 줄을 읽는다.
  console.log(`[official-status] ${read}/${queue.length} ${read > 0 ? 'ok' : 'failed'}${reason && ` (${reason})`}`);
}
