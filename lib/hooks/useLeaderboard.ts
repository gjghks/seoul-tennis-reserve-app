import useSWR from 'swr';
import type { LeaderboardResponse, LadderMatchType } from '@/lib/constants/ladder';

const fetcher = (url: string) => fetch(url).then(res => {
  if (!res.ok) throw new Error('Failed to fetch leaderboard');
  return res.json();
});

interface UseLeaderboardOptions {
  matchType?: LadderMatchType;
  district?: string;
  limit?: number;
  offset?: number;
}

export function useLeaderboard(options: UseLeaderboardOptions = {}) {
  const { matchType = 'singles', district, limit = 50, offset = 0 } = options;

  const params = new URLSearchParams({
    match_type: matchType,
    limit: String(limit),
    offset: String(offset),
  });
  if (district) params.set('district', district);

  const { data, error, isValidating, mutate } = useSWR<LeaderboardResponse>(
    `/api/ladder?${params.toString()}`,
    fetcher,
    { revalidateOnFocus: false }
  );

  return {
    players: data?.players ?? [],
    total: data?.total ?? 0,
    // 캐시를 비운 목록은 SWR이 isLoading=false로 알려 주므로 데이터 유무로 판단한다.
    // 실패한 뒤 다시 받는 동안에는 오류 안내를 그대로 두도록 불러오는 중으로 보지 않는다.
    isLoading: !data && !error,
    isValidating,
    error,
    mutate,
  };
}
