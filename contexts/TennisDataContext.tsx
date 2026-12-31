'use client';

import { createContext, useContext, ReactNode } from 'react';
import useSWR, { SWRConfig } from 'swr';
import { SeoulService } from '@/lib/seoulApi';
import { sortByAvailability } from '@/lib/utils/courtStatus';

export interface DistrictStats {
  /** distinct physical facilities (PLACENM-deduped) — used for the home headline */
  count: number;
  /** facilities with at least one open reservation — used for the home headline */
  available: number;
  /** facilities reserved outside the Seoul API (independent courts) */
  externalCount: number;
  /** open reservation SERVICE rows (회차) — used for the per-district grid badge */
  availableSlots: number;
  /** 접수 중인 회차가 없을 때 보여줄 말 */
  closedLabel?: string;
}

export interface TennisApiResponse {
  total: number;
  byDistrict: Record<string, DistrictStats>;
  courts: SeoulService[];
  lastUpdated?: string;
  stale?: boolean;
  /** 서울시 API 일부가 실패해 빠진 코트가 있을 수 있음 */
  partial?: boolean;
}

interface TennisDataContextType {
  data: TennisApiResponse | undefined;
  stats: Record<string, DistrictStats> | undefined;
  courts: SeoulService[];
  isLoading: boolean;
  error: Error | undefined;
  lastUpdated: string | undefined;
  stale: boolean;
  mutate: () => Promise<TennisApiResponse | undefined>;
}

const TennisDataContext = createContext<TennisDataContextType | null>(null);

const fetcher = async (url: string): Promise<TennisApiResponse> => {
  // 브라우저에 저장된 옛 응답을 쓰지 않는다. Cloudflare 캐시는 그대로 쓰므로 서버 부담은 늘지 않는다.
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok) throw new Error('Failed to fetch tennis data');
  return res.json();
};

export function useTennisData() {
  const context = useContext(TennisDataContext);
  if (!context) {
    throw new Error('useTennisData must be used within TennisDataProvider');
  }
  return context;
}

export function useDistrictCourts(district: string) {
  const { courts, isLoading, error } = useTennisData();
  
  const filteredCourts = courts.filter(c => c.AREANM === district);
  const sortedCourts = sortByAvailability(filteredCourts);

  return {
    courts: sortedCourts,
    isLoading,
    error,
    district,
  };
}

function TennisDataProviderInner({ 
  children,
  initialData 
}: { 
  children: ReactNode;
  initialData?: TennisApiResponse;
}) {
  const { data, error, isLoading, mutate } = useSWR<TennisApiResponse>(
    '/api/tennis',
    fetcher,
    {
      fallbackData: initialData,
      // 밤새 열어 둔 화면이 어제 상태를 보이지 않도록 돌아왔을 때 다시 받는다(최대 10분에 한 번).
      revalidateOnFocus: true,
      focusThrottleInterval: 10 * 60 * 1000,
      revalidateOnReconnect: true,
      keepPreviousData: true,
      refreshInterval: 30 * 60 * 1000, // 30 min (was 15 min — reduced for Vercel free tier CPU)
      dedupingInterval: 60 * 1000, // 1분 내 중복 요청 방지
    }
  );

  const value: TennisDataContextType = {
    data,
    stats: data?.byDistrict,
    courts: data?.courts || [],
    isLoading: isLoading && !data,
    error,
    lastUpdated: data?.lastUpdated,
    stale: data?.stale ?? false,
    mutate,
  };

  return (
    <TennisDataContext.Provider value={value}>
      {children}
    </TennisDataContext.Provider>
  );
}

export function TennisDataProvider({ 
  children,
  initialData 
}: { 
  children: ReactNode;
  initialData?: TennisApiResponse;
}) {
  return (
    <SWRConfig
      value={{
        provider: () => new Map(),
        isOnline() {
          return typeof navigator !== 'undefined' ? navigator.onLine : true;
        },
        isVisible() {
          return typeof document !== 'undefined' ? document.visibilityState === 'visible' : true;
        },
      }}
    >
      <TennisDataProviderInner initialData={initialData}>
        {children}
      </TennisDataProviderInner>
    </SWRConfig>
  );
}
