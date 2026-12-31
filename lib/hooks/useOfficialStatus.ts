'use client';

import useSWR from 'swr';
import type { SeoulService } from '@/lib/seoulApi';
import { hasOfficialPage } from '@/lib/utils/courtStatus';

const fetcher = async (url: string): Promise<{ status: string | null; checkedAt?: string }> => {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
};

/** 공식 예약 페이지에서 확인한 상태로 바꾼 코트. 확인하지 못하면 받은 코트를 그대로 준다. */
export function useOfficialStatus(court: SeoulService): { court: SeoulService; checkedAt?: string } {
  const { data } = useSWR(
    hasOfficialPage(court) ? `/api/court-status?svcId=${encodeURIComponent(court.SVCID)}` : null,
    fetcher,
    { focusThrottleInterval: 5 * 60_000, shouldRetryOnError: false }
  );
  if (!data?.status) return { court };
  return { court: data.status === court.SVCSTATNM ? court : { ...court, SVCSTATNM: data.status }, checkedAt: data.checkedAt };
}
