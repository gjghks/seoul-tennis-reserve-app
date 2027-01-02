import { toDateTimeLocalValue } from '@/lib/date';
import { isIndependentCourt, TEMPORARY_CLOSURE_STATUS } from '@/lib/data/independentCourts';

/** Status value for courts with external (non-Seoul) reservation systems */
export const EXTERNAL_RESERVATION_STATUS = '외부예약';

/** Check if court is available for reservation (display/filtering) */
export function isCourtAvailable(status: string | undefined | null): boolean {
  if (!status) return false;
  return status === '접수중' || status.includes('예약가능');
}

/**
 * 예약 경쟁(마감 비율)에 넣는 행: 지금 예약할 수 있거나, 접수 기간인데 자리가 다 찬 회차.
 * '접수종료'는 기간이 끝났을 뿐이고 '안내중'·'예약일시중지'는 아직 받지 않는 것이라 경쟁과 무관하다.
 */
export function bookingPressure(statuses: readonly string[]): { open: number; full: number; rate: number } {
  const full = statuses.filter((status) => status === '예약마감').length;
  const open = statuses.filter(isCourtAvailable).length;
  return { open, full, rate: open + full > 0 ? full / (open + full) : 0 };
}

/** Check if court uses an external reservation system */
export function isExternalReservation(status: string | undefined | null): boolean {
  return status === EXTERNAL_RESERVATION_STATUS;
}

/** Check if court is actively accepting reservations (sorting priority) */
export const isCourtAccepting = (status: string): boolean =>
  status === '접수중';

/** Get contextually appropriate reservation button label for a given status */
export function getReservationButtonLabel(status: string | undefined | null): string {
  if (!status) return '예약 불가';

  switch (status) {
    case '예약마감':
    case '접수마감':
      return '예약 마감';
    case '안내중':
      return '예약 준비중';
    case '예약일시중지':
      return '예약 일시중지';
    default:
      return '예약 불가';
  }
}

/** Sort courts with accepting courts first */
export const sortByAvailability = <T extends { SVCSTATNM: string }>(courts: T[]): T[] =>
  [...courts].sort((a, b) => {
    const aAccepting = isCourtAccepting(a.SVCSTATNM);
    const bAccepting = isCourtAccepting(b.SVCSTATNM);
    if (aAccepting && !bAccepting) return -1;
    if (!aAccepting && bAccepting) return 1;
    return 0;
  });

type StatusCourt = { SVCID: string; SVCSTATNM: string };

/** 접수 기간인 서울시 코트. 남은 자리를 공식 예약 페이지에서 확인할 수 있다. */
export const hasOfficialPage = (court: StatusCourt): boolean =>
  court.SVCID.startsWith('S') && (court.SVCSTATNM === '접수중' || court.SVCSTATNM === '예약마감');

/** 수집한 상태가 있는 외부 시설. 수집기는 예약 사이트의 오늘 칸만 본다. */
export function hasTodayOnlyStatus(court: StatusCourt): boolean {
  return isIndependentCourt(court.SVCID) && (isCourtAvailable(court.SVCSTATNM) || court.SVCSTATNM === '예약마감');
}

/** 화면에 보이는 상태. 상태를 보여줄 때는 SVCSTATNM 대신 이것을 쓴다. */
export function getStatusLabel(court: StatusCourt): string {
  if (!hasTodayOnlyStatus(court)) return court.SVCSTATNM;
  return isCourtAvailable(court.SVCSTATNM) ? '오늘 가능' : '오늘 마감';
}

/** 한 시설에 묶인 코트들의 요약. 예: "접수중 2/5개", "오늘 가능 1/1개", "외부예약" */
export function getGroupStatusLabel(courts: readonly StatusCourt[]): string {
  const accepting = courts.filter((court) => isCourtAccepting(court.SVCSTATNM));
  if (!courts.every((court) => isIndependentCourt(court.SVCID))) return `접수중 ${accepting.length}/${courts.length}개`;
  if (accepting.length > 0) return `오늘 가능 ${accepting.length}/${courts.length}개`;
  if (courts.every((court) => court.SVCSTATNM === TEMPORARY_CLOSURE_STATUS)) return TEMPORARY_CLOSURE_STATUS;
  return courts.some(hasTodayOnlyStatus) ? '오늘 마감' : EXTERNAL_RESERVATION_STATUS;
}

/** 접수 시작·마감 날짜 뒤에 붙이는 시각(" 00:00"). 외부 기관이 연계한 행은 날짜만 오므로 붙이지 않는다. */
export function receptionClock(svcId: string, value: string | undefined): string {
  return svcId.startsWith('S') && value ? ` ${toDateTimeLocalValue(value).slice(11)}` : '';
}
