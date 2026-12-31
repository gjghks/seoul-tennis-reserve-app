'use client';

import { useEffect, useState } from 'react';
import useSWR from 'swr';
import type { SeoulService } from '@/lib/seoulApi';
import { hasOfficialPage } from '@/lib/utils/courtStatus';

// 다시 확인하지 못하면 이전 답이 남는다. 받은 지 이만큼 지난 답은 쓰지 않는다.
const MAX_AGE_MS = 10 * 60_000;

const fetcher = async (url: string): Promise<{ status: string | null; checkedAt?: string; receivedAt: number }> => {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  // 기기 시계가 틀려도 되도록 서버 시각이 아니라 받은 시각으로 나이를 잰다.
  return { ...(await res.json()), receivedAt: Date.now() };
};

/** 공식 예약 페이지에서 확인한 상태로 바꾼 코트. 확인하지 못하면 받은 코트를 그대로 준다. */
export function useOfficialStatus(court: SeoulService): { court: SeoulService; checkedAt?: string } {
  const { data } = useSWR(
    hasOfficialPage(court) ? `/api/court-status?svcId=${encodeURIComponent(court.SVCID)}` : null,
    fetcher,
    { focusThrottleInterval: 5 * 60_000, shouldRetryOnError: false }
  );
  const [expired, setExpired] = useState<typeof data>();
  useEffect(() => {
    if (!data) return;
    const timer = setTimeout(() => setExpired(data), Math.max(0, data.receivedAt + MAX_AGE_MS - Date.now()));
    return () => clearTimeout(timer);
  }, [data]);

  if (!data?.status || data === expired) return { court };
  return { court: data.status === court.SVCSTATNM ? court : { ...court, SVCSTATNM: data.status }, checkedAt: data.checkedAt };
}
