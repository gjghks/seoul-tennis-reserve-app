'use client';

import { useEffect, useState, useMemo } from 'react';
import Link from 'next/link';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme } from '@/contexts/ThemeContext';
import { useToast } from '@/contexts/ToastContext';
import { supabase } from '@/lib/supabase';
import { KOREAN_TO_SLUG } from '@/lib/constants/districts';
import { useThemeClass, cn } from '@/lib/cn';
import { useRecentCourts } from '@/lib/hooks/useRecentCourts';
import { useMatchingPosts } from '@/lib/hooks/useMatchingPosts';
import { useTransfers } from '@/lib/hooks/useTransfers';
import dynamic from 'next/dynamic';
import { retryImport } from '@/lib/utils/retryImport';

const AlertSettingsSection = dynamic(
  () => retryImport(() => import('@/components/alert/AlertSettingsSection')),
  { ssr: false, loading: () => <div className="h-48 skeleton !rounded-xl mb-8" /> }
);
const UnifiedProfileSection = dynamic(
  () => retryImport(() => import('@/components/profile/UnifiedProfileSection')),
  { ssr: false, loading: () => <div className="h-80 skeleton !rounded-xl mb-8" /> }
);
const AccountDeleteSection = dynamic(
  () => retryImport(() => import('@/components/profile/AccountDeleteSection')),
  { ssr: false }
);
import { useTennisData } from '@/contexts/TennisDataContext';
import { toSavedCourt, useFavorites, type Favorite } from '@/hooks/useFavorites';
import { resolveSavedCourt } from '@/lib/utils/savedCourt';
import { ProviderBadge } from '@/components/auth/ProviderBadge';

// 개수를 모를 때 hook이 주는 0을 '0건'으로 보여주지 않는다.
function countLabel({ total, isLoading, error }: { total: number; isLoading: boolean; error?: unknown }): string {
  if (isLoading) return '불러오는 중';
  return error && total === 0 ? '불러오지 못함' : `전체 ${total}건`;
}

export default function MyPage() {
  const { user, loading: authLoading } = useAuth();
  const { isNeoBrutalism } = useTheme();
  const themeClass = useThemeClass();
  const { showToast } = useToast();
  const { recentCourts, clearRecentCourts, isHydrated } = useRecentCourts();
  // 프로필을 고치는 중에는 로그인이 풀려도 쓰던 내용을 남긴다.
  const [editingProfile, setEditingProfile] = useState(false);
  const [showAllRecent, setShowAllRecent] = useState(false);
  const RECENT_INITIAL_COUNT = 5;
  const visibleRecentCourts = useMemo(
    () => showAllRecent ? recentCourts : recentCourts.slice(0, RECENT_INITIAL_COUNT),
    [recentCourts, showAllRecent]
  );
  const hiddenCount = recentCourts.length - RECENT_INITIAL_COUNT;
  const { courts } = useTennisData();
  const { favorites, loading, error: fetchError, refetch, removeLocal } = useFavorites();
  const loadFailed = !!fetchError;
  const myMatching = useMatchingPosts({ my: user ? true : undefined, limit: 1 });
  const myTransfers = useTransfers({ my: user ? true : undefined, limit: 1 });

  useEffect(() => {
    if (loadFailed) showToast('즐겨찾기를 불러오는데 실패했습니다.', 'error');
  }, [loadFailed, showToast]);

  // 여러 회차에서 저장한 같은 코트는 한 줄로 보여주고, 삭제할 때 함께 지운다.
  const favoriteCourts = useMemo(() => {
    const rows = new Map<string, { fav: Favorite; ids: string[]; courtId: string; title: string; isOther: boolean }>();
    for (const fav of favorites) {
      const current = resolveSavedCourt(toSavedCourt(fav), courts);
      const isSame = current?.match === 'court';
      const key = isSame ? current.court.SVCID : fav.id;
      const row = rows.get(key);
      if (row) {
        row.ids.push(fav.id);
      } else {
        rows.set(key, {
          fav,
          ids: [fav.id],
          courtId: current?.court.SVCID ?? fav.svc_id,
          title: isSame ? current.court.SVCNM : fav.svc_name,
          isOther: current?.match === 'facility',
        });
      }
    }
    return Array.from(rows.values());
  }, [favorites, courts]);

  const handleDeleteFavorite = async (ids: string[]) => {
    if (!user) return;

    const { error } = await supabase
      .from('favorites')
      .delete()
      .eq('user_id', user.id)
      .in('id', ids);

    if (error) {
      showToast('즐겨찾기를 삭제하지 못했습니다. 잠시 후 다시 시도해주세요', 'error');
      return;
    }
    removeLocal(ids);
    showToast('즐겨찾기에서 제거되었습니다', 'info');
  };

  if (authLoading) {
    return (
      <div className={`container mx-auto px-4 py-6 scrollbar-hide ${themeClass('bg-nb-bg min-h-screen', '')}`}>
        <div className="flex items-center justify-center min-h-[400px]">
          <div className={themeClass('text-black dark:text-slate-100 font-bold', 'text-gray-600 dark:text-slate-400')}>로딩중...</div>
        </div>
      </div>
    );
  }

  return (
    <div className={`container mx-auto px-4 py-6 min-h-screen scrollbar-hide ${themeClass('bg-nb-bg', '')}`}>
      <div className="mb-6">
        <h1 className={`text-2xl mb-2 ${themeClass('font-black text-black dark:text-slate-100 uppercase', 'font-bold text-gray-900 dark:text-slate-100')} `}>
          {isNeoBrutalism ? '👤 마이페이지' : '마이페이지'}
        </h1>
        {user && (
          <div className="flex items-center gap-2 flex-wrap">
            <p className={themeClass('text-black/70 dark:text-slate-300 font-medium', 'text-gray-500 dark:text-slate-400')}>{user.email}</p>
            <ProviderBadge />
          </div>
        )}
      </div>

      <div className="max-w-2xl">
      {isHydrated && recentCourts.length > 0 && (
        <div className="mb-8">
          <div className="flex items-center justify-between mb-4">
            <h2 className={`text-lg flex items-center gap-2 ${themeClass('font-black text-black dark:text-slate-100 uppercase', 'font-semibold text-gray-900 dark:text-slate-100')} `}>
              {isNeoBrutalism ? '🕐' : (
                <svg className="w-5 h-5 text-green-700 dark:text-green-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              )}
              최근 본 코트 ({recentCourts.length})
            </h2>
            <button
              type="button"
              onClick={clearRecentCourts}
              className={`text-sm ${themeClass('font-bold text-black/60 dark:text-slate-400 hover:text-red-600', 'text-gray-600 dark:text-slate-400 hover:text-red-500')} transition-colors`}
            >
              전체 삭제
            </button>
          </div>
          <div className="space-y-3">
            {visibleRecentCourts.map((court) => (
              <div
                key={court.svcId}
                className={isNeoBrutalism
                  ? 'bg-white dark:bg-slate-800 border-2 border-black dark:border-[#f1f3f8] rounded-[5px] shadow-[3px_3px_0px_0px_#000] dark:shadow-[3px_3px_0px_0px_#f1f3f8] p-4 flex items-center justify-between gap-4'
                  : 'bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 p-4 flex items-center justify-between gap-4'
                }
              >
                <Link
                  href={`/${court.districtSlug}/${encodeURIComponent(court.svcId)}`}
                  className="flex-1 min-w-0"
                >
                  <h3 className={`truncate transition-colors ${themeClass('font-bold text-black dark:text-slate-100 hover:text-[#16a34a]', 'font-medium text-gray-900 dark:text-slate-100 hover:text-green-700')} `}>
                    {court.svcName}
                  </h3>
                  <p className={`text-sm truncate ${themeClass('text-black/60 dark:text-slate-400', 'text-gray-500 dark:text-slate-400')} `}>
                    {court.district} {court.placeName && `· ${court.placeName}`}
                  </p>
                </Link>
              </div>
            ))}
            {hiddenCount > 0 && (
              <button
                type="button"
                onClick={() => setShowAllRecent(!showAllRecent)}
                className={`w-full py-2.5 text-sm transition-colors ${themeClass(
                  'font-bold text-black/70 dark:text-slate-300 hover:text-black dark:hover:text-slate-100 bg-white dark:bg-slate-800 border-2 border-black dark:border-[#f1f3f8] rounded-[5px] shadow-[2px_2px_0px_0px_#000] dark:shadow-[2px_2px_0px_0px_#f1f3f8] hover:translate-x-[2px] hover:translate-y-[2px] hover:shadow-none transition-all',
                  'font-medium text-gray-500 dark:text-slate-400 hover:text-green-700 bg-gray-50 dark:bg-slate-800 rounded-xl hover:bg-gray-100 dark:hover:bg-slate-700'
                )}`}
              >
                {showAllRecent ? '접기' : `더보기 (${hiddenCount}개)`}
              </button>
            )}
          </div>
        </div>
      )}
      </div>

      {isHydrated && recentCourts.length === 0 && !user && (
        <div className={isNeoBrutalism
          ? 'bg-white dark:bg-slate-800 border-2 border-black dark:border-[#f1f3f8] rounded-[5px] shadow-[4px_4px_0px_0px_#000] dark:shadow-[4px_4px_0px_0px_#f1f3f8] py-12 px-6 text-center mb-8'
          : 'bg-white dark:bg-slate-800 rounded-2xl border border-gray-100 dark:border-slate-700 py-12 px-6 text-center mb-8'
        }>
          <svg className={themeClass('w-20 h-20 mx-auto mb-4', 'w-16 h-16 mx-auto mb-4')} viewBox="0 0 80 80" fill="none" aria-hidden="true">
            <g style={{ animation: 'gentle-float 3s ease-in-out infinite' }}>
              <circle cx="40" cy="40" r="24" className={themeClass('fill-[#bfdbfe] stroke-black stroke-[2.5]', 'fill-blue-100 stroke-blue-400 stroke-[1.5]')} />
              <circle cx="40" cy="40" r="2" className={themeClass('fill-black', 'fill-blue-500')} />
              <line x1="40" y1="40" x2="40" y2="26" className={themeClass('stroke-black stroke-[2.5]', 'stroke-blue-500 stroke-[1.5]')} strokeLinecap="round" />
              <line x1="40" y1="40" x2="52" y2="40" className={themeClass('stroke-black stroke-[2]', 'stroke-blue-400 stroke-[1]')} strokeLinecap="round" style={{ animation: 'clock-tick 3s ease-in-out infinite', transformOrigin: '40px 40px' }} />
            </g>
            <circle cx="16" cy="14" r="2.5" className={themeClass('fill-black', 'fill-blue-400')} style={{ animation: 'fav-sparkle 2.5s ease-in-out infinite', animationDelay: '0s' }} />
            <circle cx="68" cy="20" r="2" className={themeClass('fill-black', 'fill-blue-400')} style={{ animation: 'fav-sparkle 2.5s ease-in-out infinite', animationDelay: '0.7s' }} />
            <path d="M66 60 Q66 64 70 64 Q66 64 66 68 Q66 64 62 64 Q66 64 66 60 Z" className={themeClass('fill-black', 'fill-blue-300')} style={{ animation: 'fav-sparkle 2.5s ease-in-out infinite', animationDelay: '0.4s' }} />
          </svg>
          <h3 className={`text-lg mb-2 ${themeClass('font-black text-black dark:text-slate-100', 'font-semibold text-gray-900 dark:text-slate-100')} `}>
            최근 본 코트가 없습니다
          </h3>
          <p className={`mb-6 ${themeClass('text-black/60 dark:text-slate-400 font-medium', 'text-gray-500 dark:text-slate-400')} `}>
            테니스장을 둘러보면 여기에 표시됩니다
          </p>
          <Link href="/" className={isNeoBrutalism
            ? 'inline-flex items-center gap-2 bg-[#88aaee] text-black font-bold px-5 py-2.5 border-2 border-black rounded-[5px] shadow-[3px_3px_0px_0px_#000] hover:translate-x-[3px] hover:translate-y-[3px] hover:shadow-none transition-all'
            : 'inline-flex items-center gap-2 text-green-700 dark:text-green-400 font-medium hover:text-green-700'
          }>
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
            테니스장 둘러보기
          </Link>
        </div>
      )}

      {(user || editingProfile) && (
        <div className="max-w-2xl">
          <UnifiedProfileSection onEditingChange={setEditingProfile} />
        </div>
      )}

      {user && (
        <div className="max-w-2xl">
        {(myMatching.total > 0 || myTransfers.total > 0 || myMatching.error || myTransfers.error) && (
          <div className="mb-8 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Link
              href="/matching?my=1"
              className={cn(
                'p-4 flex items-center gap-4 transition-all',
                themeClass(
                  'bg-white dark:bg-slate-800 border-2 border-black dark:border-[#f1f3f8] rounded-[5px] shadow-[3px_3px_0px_0px_#000] dark:shadow-[3px_3px_0px_0px_#f1f3f8] hover:translate-x-[2px] hover:translate-y-[2px] hover:shadow-[1px_1px_0px_0px_#000] dark:hover:shadow-[1px_1px_0px_0px_#f1f3f8]',
                  'bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 hover:border-green-300 hover:shadow-sm'
                )
              )}
            >
              <div className={cn(
                'w-10 h-10 rounded-full flex items-center justify-center text-lg shrink-0',
                themeClass('bg-[#ff90e8] border-2 border-black', 'bg-green-50 dark:bg-green-950/40')
              )}>
                🤝
              </div>
              <div className="flex-1 min-w-0">
                <div className={cn('text-sm', themeClass('font-black text-black dark:text-slate-100', 'font-semibold text-gray-900 dark:text-slate-100'))}>
                  내 매칭
                </div>
                <div className={cn('text-xs', themeClass('text-black/60 dark:text-slate-400 font-bold', 'text-gray-500 dark:text-slate-400'))}>
                  {countLabel(myMatching)}
                </div>
              </div>
              <svg className={cn('w-4 h-4 shrink-0', themeClass('text-black dark:text-slate-100', 'text-gray-400 dark:text-slate-500'))} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
              </svg>
            </Link>

            <Link
              href="/transfers?my=1"
              className={cn(
                'p-4 flex items-center gap-4 transition-all',
                themeClass(
                  'bg-white dark:bg-slate-800 border-2 border-black dark:border-[#f1f3f8] rounded-[5px] shadow-[3px_3px_0px_0px_#000] dark:shadow-[3px_3px_0px_0px_#f1f3f8] hover:translate-x-[2px] hover:translate-y-[2px] hover:shadow-[1px_1px_0px_0px_#000] dark:hover:shadow-[1px_1px_0px_0px_#f1f3f8]',
                  'bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 hover:border-green-300 hover:shadow-sm'
                )
              )}
            >
              <div className={cn(
                'w-10 h-10 rounded-full flex items-center justify-center text-lg shrink-0',
                themeClass('bg-[#facc15] border-2 border-black', 'bg-orange-50 dark:bg-orange-950/40')
              )}>
                🔄
              </div>
              <div className="flex-1 min-w-0">
                <div className={cn('text-sm', themeClass('font-black text-black dark:text-slate-100', 'font-semibold text-gray-900 dark:text-slate-100'))}>
                  내 양도
                </div>
                <div className={cn('text-xs', themeClass('text-black/60 dark:text-slate-400 font-bold', 'text-gray-500 dark:text-slate-400'))}>
                  {countLabel(myTransfers)}
                </div>
              </div>
              <svg className={cn('w-4 h-4 shrink-0', themeClass('text-black dark:text-slate-100', 'text-gray-400 dark:text-slate-500'))} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
              </svg>
            </Link>
          </div>
        )}

        <AlertSettingsSection />

        <h2 className={`text-lg mb-4 flex items-center gap-2 ${themeClass('font-black text-black dark:text-slate-100 uppercase', 'font-semibold text-gray-900 dark:text-slate-100')} `}>
          {isNeoBrutalism ? '❤️' : (
            <svg className="w-5 h-5 text-green-700 dark:text-green-400" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z" />
            </svg>
          )}
          즐겨찾기 ({favoriteCourts.length})
        </h2>

        {loading ? (
          <div className="space-y-3">
            {[1, 2, 3].map((value) => (
              <div key={`skeleton-${value}`} className={`h-20 ${themeClass('skeleton-neo', 'skeleton !rounded-xl')} `} />
            ))}
          </div>
        ) : loadFailed ? (
          <div className={`p-8 text-center ${themeClass('bg-white dark:bg-slate-800 border-2 border-black dark:border-[#f1f3f8] rounded-[5px]', 'bg-white dark:bg-slate-800 rounded-2xl border border-gray-100 dark:border-slate-700')} `}>
            <p className={`mb-4 ${themeClass('text-red-600 dark:text-red-400 font-bold', 'text-red-500')} `}>
              데이터를 불러오는데 실패했습니다.
            </p>
            <button
              type="button"
              onClick={() => void refetch()}
              className={themeClass('btn-nb btn-nb-yellow', 'btn btn-secondary')}
            >
              다시 시도
            </button>
          </div>
        ) : favorites.length === 0 ? (
          <div className={isNeoBrutalism
            ? 'bg-white dark:bg-slate-800 border-2 border-black dark:border-[#f1f3f8] rounded-[5px] shadow-[4px_4px_0px_0px_#000] dark:shadow-[4px_4px_0px_0px_#f1f3f8] py-12 px-6 text-center'
            : 'bg-white dark:bg-slate-800 rounded-2xl border border-gray-100 dark:border-slate-700 py-12 px-6 text-center'
          }>
            <svg
              className={themeClass('w-24 h-24 mx-auto mb-4', 'w-20 h-20 mx-auto mb-4')}
              viewBox="0 0 96 96"
              fill="none"
              aria-hidden="true"
            >
              {/* outer heart - pulse */}
              <path
                d="M48 80S12 62 12 36c0-11.4 7.8-18 16.8-18 5.4 0 9.6 2.4 11.4 4.8L48 32l7.8-9.2C57.6 20.4 61.8 18 67.2 18 76.2 18 84 24.6 84 36 84 62 48 80 48 80z"
                className={themeClass('fill-[#f472b6]/30 stroke-black stroke-[2.5]', 'fill-pink-200/40 stroke-pink-300 stroke-[1.5]')}
                style={{ animation: 'fav-pulse 2.5s ease-in-out infinite' }}
              />
              {/* inner heart - beat */}
              <path
                d="M48 70S24 56 24 40c0-7.8 4.8-12 10.2-12 3.6 0 6.6 1.8 8.4 3.6L48 38l5.4-6.4c1.8-1.8 4.8-3.6 8.4-3.6C67.2 28 72 32.2 72 40 72 56 48 70 48 70z"
                className={themeClass('fill-[#f472b6] stroke-black stroke-[2]', 'fill-pink-400 stroke-pink-500 stroke-[1]')}
                style={{ animation: 'fav-beat 2.5s ease-in-out infinite', transformOrigin: 'center' }}
              />
              {/* sparkle top-right */}
              <circle
                cx="76" cy="20" r="3.5"
                className={themeClass('fill-black', 'fill-pink-400')}
                style={{ animation: 'fav-sparkle 2.5s ease-in-out infinite' }}
              />
              {/* sparkle top-left */}
              <circle
                cx="18" cy="28" r="2.5"
                className={themeClass('fill-black', 'fill-pink-300')}
                style={{ animation: 'fav-sparkle 2.5s ease-in-out infinite 0.6s' }}
              />
              {/* sparkle bottom-right */}
              <circle
                cx="80" cy="52" r="2"
                className={themeClass('fill-black', 'fill-pink-300')}
                style={{ animation: 'fav-sparkle 2.5s ease-in-out infinite 1.2s' }}
              />
              {/* star sparkle top */}
              <path
                d="M60 12l1.5 3 3 .5-2.2 2.1.5 3-2.8-1.5-2.8 1.5.5-3-2.2-2.1 3-.5z"
                className={themeClass('fill-black', 'fill-pink-400')}
                style={{ animation: 'fav-sparkle 2.5s ease-in-out infinite 0.3s' }}
              />
            </svg>
            <h3 className={`text-lg mb-2 ${themeClass('font-black text-black dark:text-slate-100', 'font-semibold text-gray-900 dark:text-slate-100')} `}>
              즐겨찾기가 비어있습니다
            </h3>
            <p className={`mb-6 ${themeClass('text-black/60 dark:text-slate-400 font-medium', 'text-gray-500 dark:text-slate-400')} `}>
              자주 가는 테니스장을 즐겨찾기에 추가해보세요!
            </p>
            <Link href="/" className={isNeoBrutalism
              ? 'inline-flex items-center gap-2 bg-[#88aaee] text-black font-bold px-5 py-2.5 border-2 border-black rounded-[5px] shadow-[3px_3px_0px_0px_#000] hover:translate-x-[3px] hover:translate-y-[3px] hover:shadow-none transition-all'
              : 'inline-flex items-center gap-2 text-green-700 dark:text-green-400 font-medium hover:text-green-700'
            }>
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
              테니스장 둘러보기
            </Link>
          </div>
        ) : (
          <div className="space-y-3">
            {favoriteCourts.map(({ fav, ids, courtId, title, isOther }) => {
              const districtSlug = KOREAN_TO_SLUG[fav.district] || fav.district;
              return (
                <div
                  key={fav.id}
                  className={isNeoBrutalism
                    ? 'bg-white dark:bg-slate-800 border-2 border-black dark:border-[#f1f3f8] rounded-[5px] shadow-[3px_3px_0px_0px_#000] dark:shadow-[3px_3px_0px_0px_#f1f3f8] p-4 flex items-center justify-between gap-4'
                    : 'bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 p-4 flex items-center justify-between gap-4'
                  }
                >
                  <Link
                    href={`/${districtSlug}/${encodeURIComponent(courtId)}`}
                    className="flex-1 min-w-0"
                  >
                    <h3 className={`truncate transition-colors ${themeClass('font-bold text-black dark:text-slate-100 hover:text-[#16a34a]', 'font-medium text-gray-900 dark:text-slate-100 hover:text-green-700')} `}>
                      {title}
                    </h3>
                    <p className={`text-sm truncate ${themeClass('text-black/60 dark:text-slate-400', 'text-gray-500 dark:text-slate-400')} `}>
                      {fav.district} {fav.place_name && `· ${fav.place_name}`}
                    </p>
                    {isOther && (
                      <p className={`text-sm ${themeClass('text-black/60 dark:text-slate-400', 'text-gray-500 dark:text-slate-400')}`}>같은 시설의 다른 예약</p>
                    )}
                  </Link>
                  <button
                    type="button"
                    onClick={() => handleDeleteFavorite(ids)}
                    className={`shrink-0 p-2 transition-colors ${themeClass('text-black/60 dark:text-slate-400 hover:text-red-600', 'text-gray-400 dark:text-slate-500 hover:text-red-500')} `}
                    aria-label={`${title} 즐겨찾기 삭제`}
                  >
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                    </svg>
                  </button>
                </div>
              );
            })}
          </div>
         )}

        <AccountDeleteSection />
       </div>
      )}

      {!user && (
        <div className={isNeoBrutalism
          ? 'bg-white dark:bg-slate-800 border-2 border-black dark:border-[#f1f3f8] rounded-[5px] shadow-[4px_4px_0px_0px_#000] dark:shadow-[4px_4px_0px_0px_#f1f3f8] py-12 px-6 text-center'
          : 'bg-white dark:bg-slate-800 rounded-2xl border border-gray-100 dark:border-slate-700 py-12 px-6 text-center'
        }>
          <svg className={themeClass('w-20 h-20 mx-auto mb-4', 'w-16 h-16 mx-auto mb-4')} viewBox="0 0 80 80" fill="none" aria-hidden="true">
            <g style={{ animation: 'gentle-float 3s ease-in-out infinite' }}>
              {/* lock body */}
              <rect x="24" y="38" width="32" height="24" rx="4" className={themeClass('fill-[#fca5a5] stroke-black stroke-[2.5]', 'fill-red-100 stroke-red-400 stroke-[1.5]')} />
              {/* lock shackle */}
              <path d="M30 38V28a10 10 0 0120 0v10" fill="none" className={themeClass('stroke-black stroke-[2.5]', 'stroke-red-400 stroke-[1.5]')} style={{ animation: 'lock-wiggle 4s ease-in-out infinite', transformOrigin: '40px 38px' }} />
              {/* keyhole */}
              <circle cx="40" cy="48" r="3" className={themeClass('fill-black', 'fill-red-500')} />
              <rect x="39" y="48" width="2" height="6" className={themeClass('fill-black', 'fill-red-500')} />
            </g>
            <circle cx="14" cy="20" r="2.5" className={themeClass('fill-black', 'fill-red-400')} style={{ animation: 'fav-sparkle 2.5s ease-in-out infinite', animationDelay: '0s' }} />
            <circle cx="70" cy="24" r="2" className={themeClass('fill-black', 'fill-red-400')} style={{ animation: 'fav-sparkle 2.5s ease-in-out infinite', animationDelay: '0.8s' }} />
            <path d="M64 66 Q64 70 68 70 Q64 70 64 74 Q64 70 60 70 Q64 70 64 66 Z" className={themeClass('fill-black', 'fill-red-300')} style={{ animation: 'fav-sparkle 2.5s ease-in-out infinite', animationDelay: '0.4s' }} />
          </svg>
          <h3 className={`text-lg mb-2 ${themeClass('font-black text-black dark:text-slate-100', 'font-semibold text-gray-900 dark:text-slate-100')} `}>
            로그인이 필요합니다
          </h3>
          <p className={`mb-6 ${themeClass('text-black/60 dark:text-slate-400 font-medium', 'text-gray-500 dark:text-slate-400')} `}>
            로그인하면 즐겨찾기를 이용할 수 있습니다
          </p>
          <Link href="/" className={isNeoBrutalism
            ? 'inline-flex items-center gap-2 bg-[#88aaee] text-black font-bold px-5 py-2.5 border-2 border-black rounded-[5px] shadow-[3px_3px_0px_0px_#000] hover:translate-x-[3px] hover:translate-y-[3px] hover:shadow-none transition-all'
            : 'inline-flex items-center gap-2 text-green-700 dark:text-green-400 font-medium hover:text-green-700'
          }>
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" />
            </svg>
            홈으로 돌아가기
          </Link>
        </div>
      )}
    </div>
   );
}
