import { parseKST } from '@/lib/date';
import type { SeoulService } from '@/lib/seoulApi';

/**
 * 서울시 공개 자료의 상태값은 하루 두 번(08시 반쯤, 저녁)만 바뀐다(2026-12-31 측정). 그 사이에 접수가 시작되거나
 * 끝나면 상태가 틀리므로 접수 기간으로 바로잡는다. 접수가 시작된 뒤 자리가 찼는지는 기간만으로 알 수 없어
 * 공식 예약 페이지에서 확인한다(10분마다 도는 check-alerts).
 */
const DAY_MS = 24 * 60 * 60 * 1000;
const PAGE_URL = 'https://yeyak.seoul.go.kr/web/reservation/selectReservView.do?rsv_svc_id=';
const PAGE_TIMEOUT_MS = 5_000;
const PAGES_AT_ONCE = 4;
const MAX_PAGES = 60;

// 라우트마다 모듈이 따로 실릴 수 있어 프로세스 전체에서 함께 쓴다. 서버는 한 대다.
const store = globalThis as typeof globalThis & { __officialStatuses?: Map<string, string> };
const official = (store.__officialStatuses ??= new Map());

const toMs = (value: string | undefined) => (value ? parseKST(value).getTime() : NaN);

function hasEnded(court: SeoulService, now: number): boolean {
  const end = toMs(court.RCPTENDDT);
  // 외부 기관이 연계한 행(XML-…)은 시각 없이 날짜만 온다. 서울시 행의 00:00은 실제 마감 시각이다.
  const isDateOnly = !court.SVCID.startsWith('S') && /[ T]00:00(:00)?(\.0+)?$/.test(court.RCPTENDDT);
  return now >= end + (isDateOnly ? DAY_MS : 0);
}

const isOpenedSinceUpdate = (court: SeoulService, now: number) =>
  court.SVCSTATNM === '안내중' && now >= toMs(court.RCPTBGNDT) && !hasEnded(court, now);

function currentStatus(court: SeoulService, now: number): string {
  if (['접수중', '예약마감', '안내중'].includes(court.SVCSTATNM) && hasEnded(court, now)) return '접수종료';
  if (isOpenedSinceUpdate(court, now)) return official.get(court.SVCID) ?? '접수중';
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

/** 접수가 시작됐는데 자료에는 아직 안내중인 코트의 상태를 공식 페이지에서 읽어 둔다. 받은 그대로의 목록을 넣는다. */
export async function confirmOpenedCourts(courts: SeoulService[]): Promise<void> {
  const now = Date.now();
  const targets = courts.filter((court) => court.SVCID.startsWith('S') && isOpenedSinceUpdate(court, now)).map((court) => court.SVCID);
  for (const id of official.keys()) if (!targets.includes(id)) official.delete(id);
  if (targets.length > MAX_PAGES) console.warn(`Official status: checking ${MAX_PAGES} of ${targets.length} courts`);

  for (let i = 0; i < Math.min(targets.length, MAX_PAGES); i += PAGES_AT_ONCE) {
    const batch = targets.slice(i, Math.min(i + PAGES_AT_ONCE, MAX_PAGES));
    const results = await Promise.allSettled(batch.map(readOfficialStatus));
    results.forEach((result, j) => { if (result.status === 'fulfilled') official.set(batch[j], result.value); });
    const failed = results.filter((result) => result.status === 'rejected');
    if (failed.length > 0) console.warn(`Official status: ${failed.length}/${batch.length} pages failed:`, String(failed[0].reason));
    if (failed.length === batch.length) return; // 사이트 장애로 보고 다음 실행에서 다시 시도한다.
  }
}
