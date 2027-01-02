'use client';

import useSWR from 'swr';
import { fetchJson } from '@/lib/fetchJson';
import type { MatchPost } from '@/lib/constants/matching';

interface MatchingPostResponse {
  post: MatchPost;
}

export function useMatchingPost(id: string | null) {
  const { data, error, isValidating, mutate } = useSWR<MatchingPostResponse>(
    id ? `/api/matching/${id}` : null,
    fetchJson
  );

  return {
    post: data?.post ?? null,
    isLoading: !!id && !data && !error,
    isValidating,
    error,
    mutate,
  };
}
