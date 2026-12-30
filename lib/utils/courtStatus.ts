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
