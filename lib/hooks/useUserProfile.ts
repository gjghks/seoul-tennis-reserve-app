'use client';

import useSWR from 'swr';
import { sendJson } from '@/lib/utils/sendJson';
import type { UserProfile } from '@/lib/constants/profile';

const fetcher = (url: string) => fetch(url).then(r => {
  if (!r.ok) throw new Error('Failed to fetch profile');
  return r.json();
});

export function useUserProfile() {
  const { data, error, isLoading, isValidating, mutate } = useSWR<{ profile: UserProfile | null }>(
    '/api/profile/me',
    fetcher,
    { revalidateOnFocus: false, dedupingInterval: 60000 }
  );

  const updateProfile = async (profileData: Partial<UserProfile>) => {
    const result = await sendJson<{ profile: UserProfile }>('/api/profile/me', 'PUT', profileData, '프로필 업데이트에 실패했습니다.');
    mutate(result, false);
    return result.profile;
  };

  return {
    profile: data?.profile ?? null,
    /** 받은 적이 없으면 profile이 null이라도 '프로필 없음'이 아니다. */
    isLoaded: !!data,
    isLoading,
    isValidating,
    error,
    mutate,
    updateProfile,
  };
}
