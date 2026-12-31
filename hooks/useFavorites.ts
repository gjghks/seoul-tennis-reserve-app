'use client';

import useSWR from 'swr';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabase';
import type { SavedCourt } from '@/lib/utils/savedCourt';

export interface Favorite {
  id: string;
  user_id: string;
  svc_id: string;
  svc_name: string;
  district: string;
  place_name: string | null;
  created_at: string;
}

export function toSavedCourt(fav: Pick<Favorite, 'svc_id' | 'svc_name' | 'district' | 'place_name'>): SavedCourt {
  return { svcId: fav.svc_id, name: fav.svc_name, district: fav.district, place: fav.place_name };
}

async function fetchFavorites([, userId]: readonly [string, string]): Promise<Favorite[]> {
  const { data, error } = await supabase
    .from('favorites')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data ?? [];
}

const NONE: Favorite[] = [];

/**
 * 내 즐겨찾기. 목록과 버튼이 한 번의 조회를 함께 쓴다.
 * 탭으로 돌아오면 목록을 그대로 둔 채 다시 확인해, 다른 탭에서 바꾼 내용을 반영한다.
 */
export function useFavorites() {
  const { user } = useAuth();
  const { data, error, isLoading, mutate } = useSWR(
    user ? (['favorites', user.id] as const) : null,
    fetchFavorites,
    { revalidateOnFocus: true }
  );

  return {
    favorites: data ?? NONE,
    // 실패한 뒤 자동으로 다시 시도하는 동안에는 로딩 화면으로 돌아가지 않는다.
    loading: isLoading && !error,
    /** 보여줄 목록이 없는 실패만 알린다. 뒤에서 하는 재확인이 실패하면 기존 목록을 유지한다. */
    error: data ? undefined : error,
    refetch: () => mutate(),
    /** 저장한 결과를 바로 반영하고 서버 값으로 다시 확인한다. */
    addLocal: (favorite: Favorite) => void mutate((list) => list && [favorite, ...list]),
    removeLocal: (ids: string[]) => void mutate((list) => list?.filter((fav) => !ids.includes(fav.id))),
  };
}
