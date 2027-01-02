'use client';

import { useEffect, useState } from 'react';
import useSWR from 'swr';
import { fetchJson } from '@/lib/fetchJson';
import type { SeoulDustAlertStatus } from '@/lib/airkoreaApi';

export interface KmaWeather {
  temperature: number | null;
  humidity: number | null;
  rainfall: number | null;
  windSpeed: number | null;
  sky: string | null;
}

/** 기온이 빈 답을 받았을 때 다시 물어보는 간격. 서버도 이만큼 지나야 기상청을 다시 부른다. */
const EMPTY_RETRY_MS = 60 * 1000;
/** 조회가 계속 실패하면 마지막 경보 정보를 이 시간까지만 보여준다. 서버(lib/airkoreaApi.ts)와 같다. */
const ALERT_MAX_AGE_MS = 3 * 60 * 60 * 1000;

export function useKmaWeather(nx: number, ny: number) {
  const { data, isLoading, mutate } = useSWR<KmaWeather>(`/api/weather?nx=${nx}&ny=${ny}`, fetchJson, {
    revalidateOnFocus: false,
    revalidateOnReconnect: true,
    refreshInterval: 10 * 60 * 1000,
    dedupingInterval: 10 * 60 * 1000,
    keepPreviousData: true,
  });

  const isEmpty = data?.temperature === null;
  useEffect(() => {
    if (!isEmpty) return;
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') void mutate();
    }, EMPTY_RETRY_MS);
    return () => clearInterval(timer);
  }, [isEmpty, mutate]);

  return { data, isLoading };
}

/** 서울 미세먼지 경보. 알 수 없으면 undefined이며 '경보 없음'과 다르다. */
export function useDustAlert(): SeoulDustAlertStatus | undefined {
  const { data } = useSWR<SeoulDustAlertStatus>('/api/dust-alert', fetchJson, {
    revalidateOnFocus: false,
    revalidateOnReconnect: true,
    refreshInterval: 30 * 60 * 1000,
    dedupingInterval: 30 * 60 * 1000,
    keepPreviousData: true,
  });

  const updatedAt = data?.updatedAt;
  const [expired, setExpired] = useState<string>();
  useEffect(() => {
    if (!updatedAt) return;
    const timer = setTimeout(() => setExpired(updatedAt), Date.parse(updatedAt) + ALERT_MAX_AGE_MS - Date.now());
    return () => clearTimeout(timer);
  }, [updatedAt]);

  return updatedAt && updatedAt === expired ? undefined : data;
}
