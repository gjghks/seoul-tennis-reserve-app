'use client';

import dynamic from 'next/dynamic';
import { retryImport } from '@/lib/utils/retryImport';
import PullToRefresh from 'react-simple-pull-to-refresh';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme } from '@/contexts/ThemeContext';
import { useTennisData, DistrictStats } from '@/contexts/TennisDataContext';
import { useFavorites } from '@/hooks/useFavorites';
import DistrictGrid from '@/components/district/DistrictGrid';
import AdBanner from '@/components/ads/AdBanner';
import { AD_SLOTS } from '@/lib/adConfig';
import LastUpdated from '@/components/ui/LastUpdated';
import { useThemeClass } from '@/lib/cn';
import { useCountUp } from '@/lib/hooks/useCountUp';
import { convertToWeatherGrid } from '@/lib/utils/weatherGrid';
import HomeWeatherCard from '@/components/weather/HomeWeatherCard';
import CourtSearch from '@/components/home/CourtSearch';
import DustAlertBanner from '@/components/weather/DustAlertBanner';
import SeasonBanner from '@/components/seasonal/SeasonBanner';

const SEOUL_WEATHER_GRID = convertToWeatherGrid(126.978, 37.5665);

const FavoriteCourtSection = dynamic(
  () => retryImport(() => import('@/components/favorite/FavoriteCourtSection'), { optional: true }),
  { ssr: false, loading: () => <div className="h-24" /> }
);

const RecordsPromoCard = dynamic(
  () => retryImport(() => import('@/components/home/RecordsPromoCard'), { optional: true }),
  { ssr: false, loading: () => <div className="h-16" /> }
);

const MatchingPromoCard = dynamic(
  () => retryImport(() => import('@/components/home/MatchingPromoCard'), { optional: true }),
  { ssr: false, loading: () => <div className="h-16" /> }
);

const LadderPromoCard = dynamic(
  () => retryImport(() => import('@/components/home/LadderPromoCard'), { optional: true }),
  { ssr: false, loading: () => <div className="h-16" /> }
);

const TransferPromoCard = dynamic(
  () => retryImport(() => import('@/components/home/TransferPromoCard'), { optional: true }),
  { ssr: false, loading: () => <div className="h-16" /> }
);

const TournamentPromoCard = dynamic(
  () => retryImport(() => import('@/components/home/TournamentPromoCard'), { optional: true }),
  { ssr: false, loading: () => <div className="h-16" /> }
);

const PopularCourts = dynamic(
  () => retryImport(() => import('@/components/home/PopularCourts'), { optional: true }),
  { ssr: false, loading: () => <div className="container"><div className="min-h-[460px] skeleton rounded-xl" /></div> }
);

const DiscoveryCards = dynamic(
  () => retryImport(() => import('@/components/home/DiscoveryCards'), { optional: true }),
  { ssr: false, loading: () => <div className="container"><div className="h-32 skeleton rounded-xl" /></div> }
);

const InstallPrompt = dynamic(
  () => retryImport(() => import('@/components/pwa/InstallPrompt'), { optional: true }),
  { ssr: false }
);

interface HomeContentProps {
  initialStats?: Record<string, DistrictStats>;
}

export default function HomeContent({ initialStats }: HomeContentProps) {
  const { isNeoBrutalism } = useTheme();
  const themeClass = useThemeClass();
  const { stats, isLoading, error, mutate, lastUpdated, stale } = useTennisData();
  const { user, loading: authLoading } = useAuth();
  const { favorites, loading: favLoading } = useFavorites();

  const showFavoritesAbove = !!user && !authLoading && !favLoading && favorites.length > 0;
  const favoritesLoading = !!user && !authLoading && favLoading;

  const hasStats = stats && Object.keys(stats).length > 0;
  // 서버가 자료를 받지 못하면 빈 객체가 온다. 0곳으로 보여주지 않고 불러오는 중으로 둔다.
  const hasInitialStats = initialStats && Object.keys(initialStats).length > 0;
  const displayStats = hasStats ? stats : hasInitialStats ? initialStats : undefined;

  const handleRefresh = async () => {
    await mutate();
  };

  const showLoading = isLoading && !displayStats;

  const totalAvailable = displayStats
    ? Object.values(displayStats).reduce((sum, s) => sum + s.available, 0)
    : 0;

  const totalCourts = displayStats
    ? Object.values(displayStats).reduce((sum, s) => sum + s.count, 0)
    : 0;

  // 열린 예약 회차(행) 합계 — 헤더에 '129건'으로 표기 (시설 기준 31곳과 함께)
  const totalAvailableSlots = displayStats
    ? Object.values(displayStats).reduce((sum, s) => sum + s.availableSlots, 0)
    : 0;

  const dataReady = !!displayStats && !error;
  const animAvailable = useCountUp(totalAvailable, dataReady);
  const animTotal = useCountUp(totalCourts, dataReady);
  const animSlots = useCountUp(totalAvailableSlots, dataReady);

  const RefreshIndicator = (
    <div className={`flex items-center justify-center py-4 ${themeClass('text-black dark:text-slate-100 font-bold', 'text-green-700 dark:text-green-400')}`}>
      <svg className="animate-spin h-5 w-5 mr-2" viewBox="0 0 24 24" aria-hidden="true">
        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
      </svg>
      <span>새로고침 중...</span>
    </div>
  );

  return (
    <PullToRefresh
      onRefresh={handleRefresh}
      pullingContent={
        <div className={`flex items-center justify-center py-4 ${themeClass('text-black dark:text-slate-100 font-bold', 'text-green-700 dark:text-green-400')}`}>
          <span>↓ 당겨서 새로고침</span>
        </div>
      }
      refreshingContent={RefreshIndicator}
      className={`min-h-[var(--main-height)] flex flex-col ${themeClass('bg-nb-bg', '')}`}
    >
      <SeasonBanner />
      <DustAlertBanner />
      <section className={themeClass('relative z-20 court-pattern-nb text-white py-4 lg:py-3', 'relative z-20 court-pattern text-white py-4 lg:py-3')}>
        <div className="container relative">
          <div className="flex flex-row items-center justify-between gap-2 sm:gap-4">
            <div className="min-w-0">
              <h1 className={`break-keep ${themeClass('text-2xl sm:text-2xl md:text-3xl font-black uppercase tracking-tight', 'text-2xl sm:text-2xl md:text-2xl font-bold')}`}>
                {isNeoBrutalism ? '서울 공공 테니스장' : '서울시 공공 테니스장'}
              </h1>
              <p className={`text-xs sm:text-sm hidden sm:block ${themeClass('text-white/85 font-medium', 'text-white/85')}`}>
                예약 가능한 테니스장을 찾아보세요
              </p>
              {lastUpdated && (
                <LastUpdated
                  timestamp={lastUpdated}
                  stale={stale}
                  className="mt-1"
                  tone="text-white/85"
                />
              )}
            </div>

            {!showLoading && !error && (
              <div className={`flex gap-2.5 sm:gap-6 md:gap-8 shrink-0 ${themeClass('bg-black/20 backdrop-blur-sm px-2.5 sm:px-5 py-2 sm:py-3 rounded-[5px] border-2 border-white/30', '')}`}>
                <div className="text-center">
                  <div className={`font-bold whitespace-nowrap ${themeClass('text-[var(--nb-accent-text)]', '')}`}>
                    <span className="text-2xl sm:text-3xl md:text-4xl">{animAvailable}</span>
                    <span className="text-xs sm:text-base">곳</span>
                    <span className="text-xs sm:text-base opacity-85"> · {animSlots}건</span>
                  </div>
                  <div className={`text-[10px] sm:text-xs mt-0.5 sm:mt-1 ${themeClass('text-white/85 font-semibold uppercase', 'text-white/85')}`}>예약 가능</div>
                </div>
                <div className={themeClass('w-[2px] bg-white/30', 'w-px bg-green-400/30')} />
                <div className="text-center">
                  <div className="font-bold whitespace-nowrap">
                    <span className="text-2xl sm:text-3xl md:text-4xl">{animTotal}</span>
                    <span className="text-sm sm:text-base">곳</span>
                  </div>
                  <div className={`text-[10px] sm:text-xs mt-0.5 sm:mt-1 ${themeClass('text-white/85 font-semibold uppercase', 'text-white/85')}`}>공공 테니스장</div>
                </div>
              </div>
            )}

            {showLoading && (
              <div className={`flex gap-3 sm:gap-6 shrink-0 ${themeClass('bg-black/20 px-3 sm:px-5 py-2 sm:py-3 rounded-[5px] border-2 border-white/30', '')}`}>
                <div className="text-center">
                  <div className="h-7 sm:h-9 w-10 sm:w-14 skeleton-light rounded mb-1" />
                  <div className="h-3 w-10 sm:w-14 skeleton-light rounded" />
                </div>
                <div className={themeClass('w-[2px] bg-white/30', 'w-px bg-green-400/30')} />
                <div className="text-center">
                  <div className="h-7 sm:h-9 w-10 sm:w-14 skeleton-light rounded mb-1" />
                  <div className="h-3 w-10 sm:w-14 skeleton-light rounded" />
                </div>
              </div>
            )}
          </div>
          {SEOUL_WEATHER_GRID && (
            <HomeWeatherCard nx={SEOUL_WEATHER_GRID.nx} ny={SEOUL_WEATHER_GRID.ny} />
          )}
          <CourtSearch />
        </div>
      </section>

      {/* Logged-in users with favorites see them ABOVE the feature menus. The
          login prompt / empty state stay below (rendered by the fallback further down). */}
      {showFavoritesAbove && (
        <div className="pt-4 pb-2 lg:pt-3 lg:pb-1">
          <FavoriteCourtSection />
        </div>
      )}

      {favoritesLoading && (
        <div className="container pt-4 pb-2 lg:pt-3 lg:pb-1">
          <div className={`h-5 w-28 mb-3 ${themeClass('skeleton-neo', 'skeleton')} rounded`} />
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {[1, 2].map(i => (
              <div key={`fav-above-skeleton-${i}`} className={`h-24 ${themeClass('skeleton-neo !rounded-[10px] !border-[3px]', 'skeleton !rounded-xl')}`} />
            ))}
          </div>
        </div>
      )}

      <MatchingPromoCard user={user} authLoading={authLoading} />
      <TransferPromoCard />
      <TournamentPromoCard />
      <RecordsPromoCard user={user} authLoading={authLoading} />
      <LadderPromoCard user={user} authLoading={authLoading} />

      {/* Fallback slot (below the menus): login prompt for guests, empty state for
          logged-in users without favorites. Users WITH favorites render above instead. */}
      {!showFavoritesAbove && !favoritesLoading && (
        <div className="pt-2 pb-4 lg:pt-1 lg:pb-3">
          <FavoriteCourtSection />
        </div>
      )}

      <div className="pb-4 lg:pb-3">
        <PopularCourts />
      </div>

      <section className="container pt-4 pb-6 lg:pt-3 lg:pb-4 flex-1 flex flex-col">
        <div className="mb-4 lg:mb-3">
          <div className="flex items-center gap-1.5 mb-2">
            <h2 className={themeClass('text-xl font-black text-black dark:text-slate-100 uppercase tracking-tight', 'text-lg font-semibold text-gray-900 dark:text-slate-100')}>
              지역 선택
            </h2>
          </div>
          <p className={themeClass('text-sm text-black/70 dark:text-slate-400 font-medium', 'text-sm text-gray-500 dark:text-slate-400')}>
            원하는 지역을 선택하면 해당 지역의 테니스장 목록을 확인할 수 있습니다
          </p>
        </div>

        {error && (
          <div className={themeClass('card-nb p-8 text-center bg-white dark:bg-slate-800', 'card p-8 text-center')}>
            <p className={themeClass('text-red-600 dark:text-red-400 font-bold mb-4', 'text-red-500 mb-4')}>데이터를 불러오는데 실패했습니다.</p>
            <button
              type="button"
              onClick={() => mutate()}
              className={themeClass('btn-nb btn-nb-yellow', 'btn btn-secondary')}
            >
              다시 시도
            </button>
          </div>
        )}

        {!error && (
          <DistrictGrid stats={displayStats || undefined} loading={showLoading} />
        )}
      </section>

      {AD_SLOTS.HOME_TOP && (
        <div className="container mb-4">
          <AdBanner adSlot={AD_SLOTS.HOME_TOP} adFormat="horizontal" className="min-h-[90px]" />
        </div>
      )}

      <div className="pb-4 lg:pb-3 sm:hidden">
        <DiscoveryCards />
      </div>

      <div className="container pb-6 lg:pb-4">
        <InstallPrompt />
      </div>

      {AD_SLOTS.HOME_BOTTOM && (
        <div className="container mb-4">
          <AdBanner adSlot={AD_SLOTS.HOME_BOTTOM} adFormat="auto" className="min-h-[250px]" />
        </div>
      )}
    </PullToRefresh>
  );
}
