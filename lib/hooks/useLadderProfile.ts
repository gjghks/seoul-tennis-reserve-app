import useSWR from 'swr';
import type { LadderProfile } from '@/lib/constants/ladder';

const fetcher = (url: string) => fetch(url).then(res => res.json());

interface UseLadderProfileOptions {
  enabled?: boolean;
}

export function useLadderProfile(options: UseLadderProfileOptions = {}) {
  const { enabled = true } = options;

  const { data, error, isValidating, mutate } = useSWR<{ profile: LadderProfile | null }>(
    enabled ? '/api/ladder/profile' : null,
    fetcher,
    { revalidateOnFocus: false }
  );

  return {
    profile: data?.profile ?? null,
    // 캐시를 비운 목록은 SWR이 isLoading=false로 알려 주므로 데이터 유무로 판단한다.
    isLoading: enabled && !data && (!error || isValidating),
    error,
    mutate,
  };
}
