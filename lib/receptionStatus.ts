import { parseKST } from '@/lib/date';
import type { SeoulService } from '@/lib/seoulApi';

/**
 * 서울시 공개 자료의 상태값은 하루 두 번(08시 반쯤, 저녁)만 바뀐다(2026-12-31 측정). 그 사이에 접수가 시작되거나
 * 끝나면 상태가 틀리므로 접수 기간으로 바로잡는다. 자리가 찼는지는 기간만으로 알 수 없어, 막 시작됐거나 새로
 * 열렸다고 나온 코트는 공식 예약 페이지에서 확인한다(10분마다 도는 check-alerts).
 */
const DAY_MS = 24 * 60 * 60 * 1000;
const PAGE_URL = 'https://yeyak.seoul.go.kr/web/reservation/selectReservView.do?rsv_svc_id=';
const PAGE_TIMEOUT_MS = 5_000;
const PAGES_AT_ONCE = 4;
const MAX_PAGES = 60;
// 페이지를 이만큼 계속 읽지 못하면 확인을 포기하고 서울시 자료를 그대로 쓴다.
const GIVE_UP_MS = 60 * 60 * 1000;

// 라우트마다 모듈이 따로 실릴 수 있어 프로세스 전체에서 함께 쓴다. 서버는 한 대다.
const store = globalThis as typeof globalThis & { __officialStatuses?: { byId: Map<string, string>; failingSince: number | null } };
const state = (store.__officialStatuses ??= { byId: new Map(), failingSince: null });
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

function currentStatus(court: SeoulService, now: number): string {
  if (['접수중', '예약마감', '안내중'].includes(court.SVCSTATNM) && hasEnded(court, now)) return '접수종료';
  if (court.SVCSTATNM === '접수중' || isOpenedSinceUpdate(court, now)) return official.get(court.SVCID) ?? '접수중';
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

async function readOfficialStatus(svcId: string): Promise<string> {
  const res = await fetch(PAGE_URL + encodeURIComponent(svcId), { cache: 'no-store', signal: AbortSignal.timeout(PAGE_TIMEOUT_MS) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const badge = (await res.text()).match(/class="common-badge common-badge--\w+ common-badge--md"\s*>\s*([^<]+?)\s*</)?.[1];
  const status = badge && PAGE_STATUSES[badge];
  if (!status) throw new Error('status badge not found');
  return status;
}

/**
 * 막 시작됐거나 이전에는 열려 있지 않던 코트의 상태를 공식 페이지에서 읽어 둔다. 읽지 못하면 이전 상태를 지킨다.
 * @param courts 서울시 자료를 받은 그대로의 온전한 목록
 * @param previous 지난 확인 때의 상태. 비어 있으면 막 시작된 코트만 확인한다.
 */
export async function confirmOpenedCourts(courts: SeoulService[], previous: ReadonlyMap<string, string>): Promise<void> {
  const now = Date.now();
  const targets = courts.filter((court) => court.SVCID.startsWith('S') && !hasEnded(court, now) && (
    isOpenedSinceUpdate(court, now) ||
    (court.SVCSTATNM === '접수중' && previous.size > 0 && previous.get(court.SVCID) !== '접수중')
  )).map((court) => court.SVCID);
  for (const id of official.keys()) if (!targets.includes(id)) official.delete(id);
  if (targets.length === 0) {
    state.failingSince = null;
    return;
  }

  // 먼저 이전 상태로 채운다. 서버가 다시 시작된 뒤 페이지를 읽지 못해도 마감된 코트를 열렸다고 알리지 않는다.
  const gaveUp = state.failingSince !== null && now - state.failingSince >= GIVE_UP_MS;
  for (const id of targets) {
    const known = previous.get(id);
    if (gaveUp) official.delete(id);
    else if (!official.has(id) && known && known !== '안내중') official.set(id, known);
  }

  const ids = targets.slice(0, MAX_PAGES);
  let read = 0;
  let reason = '';
  for (let i = 0; i < ids.length; i += PAGES_AT_ONCE) {
    const batch = ids.slice(i, i + PAGES_AT_ONCE);
    const results = await Promise.allSettled(batch.map(readOfficialStatus));
    let batchRead = 0;
    results.forEach((result, j) => {
      if (result.status === 'fulfilled') {
        official.set(batch[j], result.value);
        batchRead++;
      } else reason = String(result.reason);
    });
    read += batchRead;
    if (batchRead === 0) break; // 사이트 장애로 보고 다음 실행에서 다시 시도한다.
  }
  state.failingSince = read > 0 ? null : (state.failingSince ?? now);
  // deploy/check-health.sh가 이 줄을 읽는다.
  console.log(`[official-status] ${read}/${targets.length} ${read > 0 ? 'ok' : 'failed'}${reason && ` (${reason})`}`);
}
