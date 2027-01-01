'use client';

import useSWR from 'swr';
import type { MatchPost, MatchPostStatus } from '@/lib/constants/matching';
import type { MatchType } from '@/lib/constants/tennis';

interface UseMatchingPostsParams {
  district?: string;
  matchType?: MatchType;
  status?: MatchPostStatus | 'all';
  date?: string;
  my?: boolean;
  limit?: number;
  offset?: number;
}

interface MatchingPostsResponse {
  posts: MatchPost[];
  total: number;
}

const fetcher = (url: string) => fetch(url).then(r => {
  if (!r.ok) throw new Error('Failed to fetch matching posts');
  return r.json();
});

export function useMatchingPosts(params: UseMatchingPostsParams = {}) {
  const searchParams = new URLSearchParams();
  if (params.my) searchParams.set('my', 'true');
  if (params.district) searchParams.set('district', params.district);
  if (params.matchType) searchParams.set('match_type', params.matchType);
  if (params.status) searchParams.set('status', params.status);
  if (params.date) searchParams.set('date', params.date);
  if (params.limit) searchParams.set('limit', String(params.limit));
  if (params.offset) searchParams.set('offset', String(params.offset));

  const qs = searchParams.toString();
  const url = `/api/matching${qs ? `?${qs}` : ''}`;

  const { data, error, isValidating, mutate } = useSWR<MatchingPostsResponse>(
    url,
    fetcher,
    { revalidateOnFocus: false, dedupingInterval: 15000 }
  );

  return {
    posts: data?.posts ?? [],
    total: data?.total ?? 0,
    // 캐시를 비운 목록은 SWR이 isLoading=false로 알려 주므로 데이터 유무로 판단한다.
    // 실패한 뒤 다시 받는 동안에는 오류 안내를 그대로 두도록 불러오는 중으로 보지 않는다.
    isLoading: !data && !error,
    isValidating,
    error,
    mutate,
  };
}
