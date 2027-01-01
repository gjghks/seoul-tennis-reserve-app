'use client';

import useSWR from 'swr';
import { useThemeClass } from '@/lib/cn';
import { AnimatedWeatherIcon } from '@/components/icons/weather';
import type { AirQualityData } from '@/lib/airQualityApi';
import { resolveAirQualityGradeColor, isAirQualityBad, resolvePmColor, resolvePmColorNeo, resolvePmColorLight, getOverallDustAlert, getDustAlertColor } from '@/lib/airQualityApi';
import type { SeoulDustAlertStatus } from '@/lib/airkoreaApi';

interface WeatherBadgeProps {
  nx: number;
  ny: number;
  isOutdoor?: boolean;
  compact?: boolean;
  district?: string;
}

interface WeatherResponse {
  temperature: number | null;
  humidity: number | null;
  rainfall: number | null;
  windSpeed: number | null;
  sky: string | null;
}

const weatherFetcher = async (url: string): Promise<WeatherResponse> => {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error('Failed to fetch weather');
  }
  return response.json();
};

const airFetcher = async (url: string): Promise<AirQualityData> => {
  const response = await fetch(url);
  if (!response.ok) throw new Error('Failed to fetch air quality');
  return response.json();
};

const dustAlertFetcher = async (url: string): Promise<SeoulDustAlertStatus> => {
  const response = await fetch(url);
  if (!response.ok) throw new Error('Failed to fetch dust alert');
  return response.json();
};

function resolveWeatherState(weather: WeatherResponse) {
  const snow = weather.sky === '눈' || weather.sky === '비/눈';
  const rain = weather.sky === '비' || weather.sky === '소나기' || weather.sky === '비/눈' || (weather.rainfall ?? 0) > 0;

  if (snow) {
    return { icon: '❄️', warning: '강설 주의' as const };
  }

  if (rain) {
    return { icon: '🌧️', warning: '우천 주의' as const };
  }

  if (weather.sky === '맑음') {
    return { icon: '☀️', warning: null };
  }

  return { icon: '☁️', warning: null };
}

export default function WeatherBadge({ nx, ny, isOutdoor = false, compact = false, district }: WeatherBadgeProps) {
  const themeClass = useThemeClass();

  const { data, isLoading } = useSWR<WeatherResponse>(`/api/weather?nx=${nx}&ny=${ny}`, weatherFetcher, {
    revalidateOnFocus: false,
    revalidateOnReconnect: true,
    refreshInterval: 10 * 60 * 1000,
    dedupingInterval: 10 * 60 * 1000,
    keepPreviousData: true,
  });

  const airQualityUrl = district ? `/api/air-quality?district=${encodeURIComponent(district)}` : null;
  const { data: airData } = useSWR<AirQualityData>(airQualityUrl, airFetcher, {
    revalidateOnFocus: false,
    revalidateOnReconnect: true,
    refreshInterval: 30 * 60 * 1000,
    dedupingInterval: 30 * 60 * 1000,
    keepPreviousData: true,
  });

  const { data: officialAlert } = useSWR<SeoulDustAlertStatus>(
    '/api/dust-alert',
    dustAlertFetcher,
    {
      revalidateOnFocus: false,
      revalidateOnReconnect: true,
      refreshInterval: 30 * 60 * 1000,
      dedupingInterval: 30 * 60 * 1000,
      keepPreviousData: true,
    }
  );

  if (isLoading) {
    if (compact) return null;
    return (
      <div className={themeClass('h-10 w-44 skeleton-neo', 'h-10 w-40 skeleton rounded-full')} />
    );
  }

  if (!data) {
    return null;
  }

  const hasWeatherData = [data.temperature, data.humidity, data.rainfall, data.windSpeed].some((value) => value !== null) || data.sky !== null;
  if (!hasWeatherData || data.temperature === null) {
    return null;
  }

  const weatherState = resolveWeatherState(data);
  const hasPrecipitation = weatherState.warning !== null;
  const warningLabel = isOutdoor && hasPrecipitation ? weatherState.warning : null;
  const airBad = airData ? isAirQualityBad(airData.grade) : false;
  const airGradeColor = airData?.grade ? resolveAirQualityGradeColor(airData.grade) : null;
  const dustAlert = airData ? getOverallDustAlert(airData.pm25, airData.pm10) : { level: null, type: null, value: null };
  const dustAlertColor = dustAlert.level ? getDustAlertColor(dustAlert.level) : null;
  const isOfficialAlert = officialAlert?.hasAlert === true;
  const alertSuffix = isOfficialAlert ? ' 발령 중' : '급';

  if (compact) {
    const hasAirData = airData && airData.grade !== '정보없음' && airGradeColor;

    let pillStyle: { bg: string; text: string; border: string };
    let pillStyleNeo: { bg: string; text: string; border: string };

    if (hasPrecipitation) {
      pillStyle = { bg: 'bg-blue-50 dark:bg-blue-950/40', text: 'text-blue-700 dark:text-blue-300', border: 'border-blue-200 dark:border-blue-900' };
      pillStyleNeo = { bg: 'bg-[#88aaee]', text: 'text-black', border: 'border-black' };
    } else if (dustAlert.level === '경보') {
      pillStyle = { bg: 'bg-red-50 dark:bg-red-950/40', text: 'text-red-700 dark:text-red-300', border: 'border-red-300 dark:border-red-900' };
      pillStyleNeo = { bg: 'bg-[#fca5a5]', text: 'text-black', border: 'border-black' };
    } else if (dustAlert.level === '주의보') {
      pillStyle = { bg: 'bg-orange-50 dark:bg-orange-950/40', text: 'text-orange-700 dark:text-orange-300', border: 'border-orange-300 dark:border-orange-900' };
      pillStyleNeo = { bg: 'bg-[#facc15]', text: 'text-black', border: 'border-black' };
    } else if (airBad) {
      const isVeryBad = airData?.grade === '매우나쁨';
      pillStyle = isVeryBad
        ? { bg: 'bg-red-50 dark:bg-red-950/40', text: 'text-red-700 dark:text-red-300', border: 'border-red-200 dark:border-red-900' }
        : { bg: 'bg-orange-50 dark:bg-orange-950/40', text: 'text-orange-700 dark:text-orange-300', border: 'border-orange-200 dark:border-orange-900' };
      pillStyleNeo = isVeryBad
        ? { bg: 'bg-[#fca5a5]', text: 'text-black', border: 'border-black' }
        : { bg: 'bg-[#facc15]', text: 'text-black', border: 'border-black' };
    } else {
      pillStyle = { bg: 'bg-green-50 dark:bg-green-950/40', text: 'text-green-700 dark:text-green-300', border: 'border-green-200 dark:border-green-900' };
      pillStyleNeo = { bg: 'bg-[#a3e635]', text: 'text-black', border: 'border-black' };
    }

    return (
      <span className={themeClass(
        `inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[5px] border-2 ${pillStyleNeo.border} ${pillStyleNeo.bg} ${pillStyleNeo.text} text-xs font-black`,
        `inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border ${pillStyle.border} ${pillStyle.bg} ${pillStyle.text} text-xs font-semibold`
      )}>
        <AnimatedWeatherIcon sky={data.sky} rainfall={data.rainfall} size={16} />
        <span>{Math.round(data.temperature)}°C</span>
        {data.sky && <span className={themeClass('opacity-70', 'opacity-70')}>{data.sky}</span>}
        {hasAirData && (
          <>
            <span className={themeClass('opacity-40', 'opacity-30')}>·</span>
            <span className="text-sm leading-none">{airGradeColor!.icon}</span>
            <span>{airData!.grade}</span>
            {airData!.pm25 !== null && (
              <span className={themeClass(resolvePmColorNeo('pm25', airData!.pm25), resolvePmColorLight('pm25', airData!.pm25))}>
                {airData!.pm25}
              </span>
            )}
            {dustAlert.level && (
              <span className={themeClass('font-black', 'font-bold')}>
                {dustAlert.level}{alertSuffix}
              </span>
            )}
          </>
        )}
      </span>
    );
  }

  return (
    <div className="flex items-center gap-2 flex-wrap">
      <div
        className={themeClass(
          'inline-flex items-center gap-2 px-3 py-2 bg-white dark:bg-slate-800 border-2 border-black dark:border-slate-700 rounded-[5px] shadow-[3px_3px_0px_0px_#000] dark:shadow-[3px_3px_0px_0px_#f1f3f8]',
          'inline-flex items-center gap-2 px-3 py-2 bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-full'
        )}
      >
        <AnimatedWeatherIcon sky={data.sky} rainfall={data.rainfall} size={18} />
        <span className={themeClass('text-sm font-black text-black dark:text-slate-100', 'text-sm font-semibold text-gray-800 dark:text-slate-200')}>
          {Math.round(data.temperature)}°C
        </span>
        {hasPrecipitation && (
          <span className={themeClass('text-xs font-bold text-black/80 dark:text-slate-300', 'text-xs text-gray-500 dark:text-slate-400')}>
            강수 {data.rainfall ?? 0}mm
          </span>
        )}
      </div>

      {warningLabel && (
        <span
          className={themeClass(
            'inline-flex items-center px-2.5 py-1 text-xs font-black uppercase bg-[#fef08a] text-black border-2 border-black rounded-[5px]',
            'inline-flex items-center px-2.5 py-1 text-xs font-semibold bg-amber-100 text-amber-800 rounded-full border border-amber-200'
          )}
        >
          {warningLabel}
        </span>
      )}

      {dustAlertColor && dustAlert.level && (
        <span
          className={themeClass(
            `inline-flex items-center gap-1 px-2.5 py-1 text-xs font-black uppercase ${dustAlertColor.bgNeo} ${dustAlertColor.textNeo} border-2 ${dustAlertColor.borderNeo} rounded-[5px]`,
            `inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold ${dustAlertColor.bg} ${dustAlertColor.text} rounded-full border ${dustAlertColor.border}`
          )}
        >
          {dustAlertColor.icon} {dustAlert.type === 'pm25' ? '초미세먼지' : '미세먼지'} {dustAlert.level}{alertSuffix}
        </span>
      )}

      {airBad && !dustAlert.level && airGradeColor && (
        <span
          className={themeClass(
            `inline-flex items-center gap-1 px-2.5 py-1 text-xs font-black uppercase ${airGradeColor.bgNeo} ${airGradeColor.textNeo} border-2 border-black rounded-[5px]`,
            `inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold ${airGradeColor.bg} ${airGradeColor.text} rounded-full border border-current/20`
          )}
        >
          {airGradeColor.icon} 미세먼지 {airData!.grade}
          {airData!.pm25 !== null && (
            <span className={themeClass(resolvePmColorNeo('pm25', airData!.pm25), resolvePmColor('pm25', airData!.pm25))}>
              · PM2.5 {airData!.pm25}
            </span>
          )}
        </span>
      )}
    </div>
  );
}
