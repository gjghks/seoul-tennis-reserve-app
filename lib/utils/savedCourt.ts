import type { SeoulService } from '@/lib/seoulApi';
import { parseKST } from '@/lib/date';
import { cleanCourtName } from './courtName';
import { isCourtAvailable } from './courtStatus';

/**
 * 서울시는 예약 회차마다 SVCID를 새로 발급한다. 회원이 저장한 코트(즐겨찾기, 알림)는 SVCID가 아니라
 * 시설(구 + PLACENM)과, 날짜를 뺀 예약명으로 다음 회차에서 다시 찾는다.
 */
export interface SavedCourt {
  svcId: string;
  name: string;
  district: string;
  place: string | null | undefined;
}

type CourtRow = Pick<SeoulService, 'SVCID' | 'SVCNM' | 'AREANM' | 'PLACENM' | 'SVCSTATNM' | 'RCPTBGNDT' | 'RCPTENDDT'>;

/** 예약명에서 회차마다 바뀌는 날짜를 뺀 값. 코트 번호, 요일, 시간대는 남는다. */
export function courtLine(name: string): string {
  return cleanCourtName(name)
    .toLowerCase()
    .replace(/예약\s*\d{1,2}\s*월.*$/, '')
    .replace(/(20)?\d{2}\s*년|20\d{2}/g, '')
    .replace(/^[\s_]*\d+\.\s/, '')
    .replace(/\d{1,2}\s*월(\s*\d{1,2}\s*일)?/g, '')
    .replace(/(\d{1,2}|~)\s*\/\s*\d{1,2}/g, '')
    .replace(/\d{1,2}\s*일/g, '')
    .replace(/까지만?/g, '')
    .replace(/[^0-9a-z가-힣]/g, '');
}

function sameFacility(saved: SavedCourt, court: CourtRow): boolean {
  const place = saved.place?.trim();
  return !!place && court.AREANM === saved.district && court.PLACENM?.trim() === place;
}

export function sameCourt(saved: SavedCourt, court: CourtRow): boolean {
  return court.SVCID === saved.svcId ||
    (sameFacility(saved, court) && courtLine(court.SVCNM) === courtLine(saved.name));
}

const isEnded = (court: CourtRow) => court.SVCSTATNM === '접수종료';

/** 예약 가능한 회차, 아직 끝나지 않은 회차, 접수가 가장 늦게 시작된 회차 순으로 고른다. */
function currentRound<T extends CourtRow>(rounds: T[]): T {
  const rank = (court: T) => (isCourtAvailable(court.SVCSTATNM) ? 2 : isEnded(court) ? 0 : 1);
  return rounds.reduce((best, round) => {
    const byStatus = rank(round) - rank(best);
    if (byStatus !== 0) return byStatus > 0 ? round : best;
    return (round.RCPTBGNDT ?? '') > (best.RCPTBGNDT ?? '') ? round : best;
  });
}

/**
 * 저장한 코트의 현재 회차. 같은 코트가 없거나 지난 회차만 남았으면(예약명이 바뀐 경우)
 * 같은 시설의 다른 예약(match: 'facility')을 돌려준다.
 */
export function resolveSavedCourt<T extends CourtRow>(
  saved: SavedCourt,
  courts: T[]
): { court: T; match: 'court' | 'facility' } | null {
  const same = courts.filter((court) => sameCourt(saved, court));
  const facility = courts.filter((court) => sameFacility(saved, court));
  if (same.length > 0 && (!same.every(isEnded) || facility.every(isEnded))) {
    return { court: currentRound(same), match: 'court' };
  }
  if (facility.length > 0) return { court: currentRound(facility), match: 'facility' };
  return null;
}

const NEW_ROUND_WINDOW_MS = 3 * 24 * 60 * 60 * 1000;

/**
 * 처음 보거나 안내중이던 SVCID가 접수 중이면 새 회차가 열린 것이다. 상태 기록이 비었거나(첫 실행) 오래전에 접수를
 * 시작한 행이 목록에 다시 나타난 경우는 새 회차로 보지 않는다.
 */
export function isNewRound(court: CourtRow, previousStatuses: Map<string, string>, now: Date = new Date()): boolean {
  if (previousStatuses.size === 0) return false;
  const previous = previousStatuses.get(court.SVCID);
  if (previous !== undefined && previous !== '안내중') return false;
  if (!isCourtAvailable(court.SVCSTATNM) || !court.RCPTBGNDT) return false;
  return now.getTime() - parseKST(court.RCPTBGNDT).getTime() < NEW_ROUND_WINDOW_MS;
}

const SAME_ROUND_MS = 7 * 24 * 60 * 60 * 1000;

function startsInSameRound(a: CourtRow, b: CourtRow): boolean {
  if (!a.RCPTBGNDT || !b.RCPTBGNDT) return false;
  return Math.abs(parseKST(a.RCPTBGNDT).getTime() - parseKST(b.RCPTBGNDT).getTime()) <= SAME_ROUND_MS;
}

/**
 * 같은 코트가 열렸거나, 같은 시설에 새 회차가 열렸는데 저장한 코트는 그 회차에 없으면(예약명이 바뀐 경우) 알린다.
 * 지난 회차는 새 회차가 열린 뒤에도 목록에 남으므로 접수 기간으로 구분한다. 한 회차라도 코트마다 시작이나 종료가
 * 며칠씩 다르므로, 접수 시작이 일주일 안이면 같은 회차로 본다.
 */
export function alertCovers(saved: SavedCourt, opened: CourtRow, courts: CourtRow[], newRound: boolean): boolean {
  if (sameCourt(saved, opened)) return true;
  return newRound && sameFacility(saved, opened) && !courts.some(
    (court) => sameCourt(saved, court) &&
      ((court.RCPTENDDT ?? '') >= (opened.RCPTENDDT ?? '') || startsInSameRound(court, opened))
  );
}
