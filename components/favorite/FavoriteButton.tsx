'use client';

import { useCallback, useMemo, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { supabase } from '@/lib/supabase';
import { toSavedCourt, useFavorites, type Favorite } from '@/hooks/useFavorites';
import { sameCourt } from '@/lib/utils/savedCourt';
import LoginPrompt from '@/components/auth/LoginPrompt';
import { useThemeClass } from '@/lib/cn';
import Spinner from '@/components/ui/Spinner';

interface FavoriteButtonProps {
  svcId: string;
  svcName: string;
  district: string;
  placeName?: string;
  className?: string;
  showLabel?: boolean;
}

export default function FavoriteButton({
  svcId,
  svcName,
  district,
  placeName,
  className = '',
  showLabel = false,
}: FavoriteButtonProps) {
  const { user, loading: authLoading } = useAuth();
  const themeClass = useThemeClass();
  const { showToast } = useToast();
  // 지난 회차에 저장한 행도 같은 코트면 즐겨찾기로 본다. 해제하면 그 행을 모두 지운다.
  const { favorites, loading: favoritesLoading, error: favoritesError, refetch, addLocal, removeLocal } = useFavorites();
  const findSaved = useCallback((list: Favorite[]) => {
    const court = { SVCID: svcId, SVCNM: svcName, AREANM: district, PLACENM: placeName ?? '', SVCSTATNM: '', RCPTBGNDT: '', RCPTENDDT: '' };
    return list
      .filter((fav) => fav.district === district && sameCourt(toSavedCourt(fav), court))
      .map((fav) => fav.id);
  }, [svcId, svcName, district, placeName]);
  const savedIds = useMemo(() => findSaved(favorites), [findSaved, favorites]);
  const isFavorite = savedIds.length > 0;
  const [loading, setLoading] = useState(false);
  const [showLoginPrompt, setShowLoginPrompt] = useState(false);

  const handleClick = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    if (!user) {
      setShowLoginPrompt(true);
      return;
    }

    setLoading(true);

    try {
      if (favoritesError) {
        // 목록을 못 불러와 저장 여부를 모른다. 먼저 확인해야 같은 코트를 두 번 저장하지 않는다.
        const latest = await refetch();
        if (!latest) throw new Error('favorites unavailable');
        if (findSaved(latest).length > 0) {
          showToast('이미 즐겨찾기에 있는 테니스장입니다', 'info');
          return;
        }
      }

      if (isFavorite) {
        // 즐겨찾기 삭제
        const { error } = await supabase
          .from('favorites')
          .delete()
          .eq('user_id', user.id)
          .in('id', savedIds);

        if (error) throw error;
        removeLocal(savedIds);
        showToast('즐겨찾기에서 제거되었습니다', 'info');
      } else {
        const { data, error } = await supabase
          .from('favorites')
          .insert([{
            user_id: user.id,
            svc_id: svcId,
            svc_name: svcName,
            district: district,
            place_name: placeName,
          }])
          .select('*')
          .single();

        if (error) throw error;
        addLocal(data);
        showToast('즐겨찾기에 추가되었습니다', 'success');
      }
     } catch (error) {
       console.error('Failed to toggle favorite:', error);
       showToast('오류가 발생했습니다. 다시 시도해주세요.', 'error');
       void refetch();
    } finally {
      setLoading(false);
    }
  };

  if (authLoading) {
    return (
      <div className={`w-8 h-8 ${themeClass('skeleton-neo', 'skeleton rounded-lg')} ${className}`} />
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        disabled={loading || favoritesLoading}
        aria-label={isFavorite ? '즐겨찾기 해제' : '즐겨찾기 추가'}
        aria-pressed={isFavorite}
        className={`interact-favorite${isFavorite ? ' is-active' : ''} ${themeClass(
          `flex items-center gap-2 px-3 py-2 border-2 border-black dark:border-[#f1f3f8] rounded-[5px] transition-all active:duration-0 font-bold ${
            isFavorite
              ? 'bg-[#f472b6] text-black shadow-[3px_3px_0px_0px_#000]'
              : 'bg-white text-black shadow-[3px_3px_0px_0px_#000] dark:shadow-[3px_3px_0px_0px_#f1f3f8] active:bg-[#f472b6]'
          } ${loading ? 'cursor-not-allowed' : 'active:translate-x-[3px] active:translate-y-[3px] active:shadow-none'} ${className}`,
          `flex items-center gap-2 px-3 py-2 rounded-lg transition-all active:duration-0 ${
            isFavorite
              ? 'bg-pink-50 dark:bg-pink-950/40 text-pink-600 dark:text-pink-300'
              : 'bg-gray-100 dark:bg-slate-800 text-gray-500 dark:text-slate-400 active:text-pink-600'
          } ${loading ? 'cursor-not-allowed' : 'active:bg-pink-50 dark:active:bg-pink-950/40'} ${className}`
        )}`}
      >
        {loading ? (
          <Spinner />
        ) : (
          <svg
            className="w-5 h-5"
            fill={isFavorite ? 'currentColor' : 'none'}
            stroke="currentColor"
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z"
            />
          </svg>
        )}
        {showLabel && (
          <span className={`text-sm ${themeClass('uppercase', '')}`}>
            {isFavorite ? '즐겨찾기 해제' : '즐겨찾기'}
          </span>
        )}
      </button>

      <LoginPrompt
        isOpen={showLoginPrompt}
        onClose={() => setShowLoginPrompt(false)}
        message="즐겨찾기 기능을 사용하려면 로그인해주세요."
      />
    </>
  );
}
