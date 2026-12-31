'use client';

import useSWR from 'swr';
import type { RecordStats } from '@/lib/constants/tennis';

interface UseRecordStatsParams {
  from?: string;
  to?: string;
}

const fetcher = (url: string) => fetch(url).then(r => {
  if (!r.ok) throw new Error('Failed to fetch stats');
  return r.json();
});

export function useRecordStats(params: UseRecordStatsParams & { enabled?: boolean } = {}) {
  const { enabled = true, from, to } = params;
  const searchParams = new URLSearchParams();
  if (from) searchParams.set('from', from);
  if (to) searchParams.set('to', to);

  const qs = searchParams.toString();
  const url = enabled ? `/api/records/stats${qs ? `?${qs}` : ''}` : null;

  const { data, error, isValidating, mutate } = useSWR<{ stats: RecordStats }>(
    url,
    fetcher,
    { revalidateOnFocus: false, dedupingInterval: 30000 }
  );

  return {
    stats: data?.stats ?? null,
    // 캐시를 비운 목록은 SWR이 isLoading=false로 알려 주므로 데이터 유무로 판단한다.
    isLoading: enabled && !data && (!error || isValidating),
    error,
    mutate,
  };
}
