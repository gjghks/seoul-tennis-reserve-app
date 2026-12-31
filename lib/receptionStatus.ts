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
// 이만큼 연속으로 한 페이지도 읽지 못하면, 마지막으로 페이지를 읽은 뒤에 바뀐 서울시 자료는 확인 없이 믿는다.
const GIVE_UP_AFTER_RUNS = 6;

export interface OfficialReading {
  status: string;
  /** 읽은 시각(ms) */
  at: number;
}

// 라우트마다 모듈이 따로 실릴 수 있어 프로세스 전체에서 함께 쓴다. 서버는 한 대다.
const store = globalThis as typeof globalThis & { __officialStatuses?: { byId: Map<string, string>; attemptedAt: Map<string, number>; feedWhenRead: Map<string, string>; readings: Map<string, OfficialReading>; failedRuns: number } };
const state = (store.__officialStatuses ??= { byId: new Map(), attemptedAt: new Map(), feedWhenRead: new Map(), readings: new Map(), failedRuns: 0 });
const official = state.byId;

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
  if (isOpenedSinceUpdate(court, now)) return official.get(court.SVCID) ?? '접수중';
  if (isInReception(court)) return official.get(court.SVCID) ?? court.SVCSTATNM;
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

const PAGE_STATUSES: Record<string, string> = {
  안내중: '안내중', 접수중: '접수중', 예약마감: '예약마감', 접수종료: '접수종료', '예약 일시정지': '예약일시중지',
};

/** 공식 페이지에서 마지막으로 실제로 읽은 상태. byId와 달리 이전 상태로 채운 값은 들어 있지 않다. */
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
  const targets = courts.filter((court) => court.SVCID.startsWith('S') && !hasEnded(court, now) && (
    isOpenedSinceUpdate(court, now) ||
    (court.SVCSTATNM === '접수중' && previous.size > 0 && previous.get(court.SVCID) !== '접수중') ||
    (watched.has(court.SVCID) && isInReception(court))
  ));
  const urgentIds = new Set(targets.map((court) => court.SVCID));
  const others = courts.filter((court) => court.SVCID.startsWith('S') && !hasEnded(court, now) && isInReception(court) && !urgentIds.has(court.SVCID));
  const checked = [...targets, ...others];
  const ids = new Set(checked.map((court) => court.SVCID));
  for (const map of [official, state.attemptedAt, state.feedWhenRead]) for (const id of map.keys()) if (!ids.has(id)) map.delete(id);
  if (checked.length === 0) {
    state.failedRuns = 0;
    return;
  }

  const followFeed = new Set<string>();
  // 먼저 이전 상태로 채운다. 서버가 다시 시작된 뒤 페이지를 읽지 못해도 상태가 바뀐 것으로 보고 알리지 않는다.
  // 급하지 않은 코트는 페이지를 읽은 뒤에 서울시 자료가 바뀌었으면 자료가 더 새로우므로 자료를 따르고 먼저 다시 읽는다.
  for (const { SVCID, SVCSTATNM } of others) {
    if (!state.feedWhenRead.has(SVCID) || state.feedWhenRead.get(SVCID) === SVCSTATNM) continue;
    for (const map of [official, state.attemptedAt, state.feedWhenRead]) map.delete(SVCID);
    followFeed.add(SVCID);
  }
  const gaveUp = state.failedRuns >= GIVE_UP_AFTER_RUNS;
  for (const { SVCID, SVCSTATNM } of checked) {
    if (followFeed.has(SVCID)) continue;
    const known = previous.get(SVCID);
    if (gaveUp && SVCSTATNM !== '안내중' && state.feedWhenRead.get(SVCID) !== SVCSTATNM) official.delete(SVCID);
    else if (!official.has(SVCID) && known && known !== '안내중') official.set(SVCID, known);
  }

  // 오래 확인하지 않은 코트부터 읽는다. 늘 실패하는 페이지가 앞을 막지 않도록 실패한 시도도 센다.
  const feed = new Map(checked.map((court) => [court.SVCID, court.SVCSTATNM]));
  const oldestFirst = (list: SeoulService[]) => list.map((court) => court.SVCID).sort((a, b) => (state.attemptedAt.get(a) ?? 0) - (state.attemptedAt.get(b) ?? 0));
  const queue = [...oldestFirst(targets), ...oldestFirst(others).slice(0, ROTATION_PER_RUN)];
  let read = 0;
  let next = 0;
  let reason = '';
  while (next < queue.length && Date.now() - now < READ_BUDGET_MS) {
    const batch = queue.slice(next, next + PAGES_AT_ONCE);
    const results = await Promise.allSettled(batch.map(readOfficialStatus));
    let batchRead = 0;
    results.forEach((result, j) => {
      state.attemptedAt.set(batch[j], Date.now());
      if (result.status === 'fulfilled') {
        official.set(batch[j], result.value);
        state.feedWhenRead.set(batch[j], feed.get(batch[j])!);
        batchRead++;
      } else reason = String(result.reason);
    });
    read += batchRead;
    if (batchRead === 0) break; // 사이트 장애로 보고 다음 실행에서 다시 시도한다.
    next += PAGES_AT_ONCE;
  }
  // 페이지는 읽히는데 차례가 오지 않은 코트는 확인할 때까지 열렸다고 하지 않는다.
  if (read > 0) {
    const waiting = new Set(queue.slice(next));
    for (const { SVCID, SVCSTATNM } of targets) {
      if (waiting.has(SVCID) && SVCSTATNM !== '예약마감' && !official.has(SVCID)) official.set(SVCID, '안내중');
    }
  }
  state.failedRuns = read > 0 ? 0 : state.failedRuns + 1;
  // deploy/check-health.sh가 이 줄을 읽는다.
  console.log(`[official-status] ${read}/${queue.length} ${read > 0 ? 'ok' : 'failed'}${reason && ` (${reason})`}`);
}
