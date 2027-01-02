'use client';

import useSWR from 'swr';
import { useThemeClass } from '@/lib/cn';
import { AnimatedWeatherIcon } from '@/components/icons/weather';
import type { AirQualityData } from '@/lib/airQualityApi';
import { resolveAirQualityGradeColor, getDustGrade, resolveAirWarning, resolvePmColor, resolveDustAlert, getDustAlertColor } from '@/lib/airQualityApi';
import { refreshEvery, useDustAlert, useKmaWeather, type KmaWeather } from './useWeatherData';

interface WeatherBadgeProps {
  nx: number;
  ny: number;
  isOutdoor?: boolean;
  compact?: boolean;
  district?: string;
}

const airFetcher = async (url: string): Promise<AirQualityData> => {
  const response = await fetch(url);
  if (!response.ok) throw new Error('Failed to fetch air quality');
  return response.json();
};

function resolveWeatherState(weather: KmaWeather) {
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

  const { data, isLoading } = useKmaWeather(nx, ny);

  const airQualityUrl = district ? `/api/air-quality?district=${encodeURIComponent(district)}` : null;
  const { data: airData } = useSWR<AirQualityData>(airQualityUrl, airFetcher, refreshEvery(30 * 60 * 1000));

  const officialAlert = useDustAlert();

  // 기온이 없어도 대기질과 경보는 보여준다
  const weather = data && data.temperature !== null ? { ...data, temperature: data.temperature } : null;
  const weatherState = weather && resolveWeatherState(weather);
  const hasPrecipitation = weatherState != null && weatherState.warning !== null;
  const warningLabel = isOutdoor && hasPrecipitation ? weatherState.warning : null;
  const dustGrade = getDustGrade(airData);
  const airWarning = resolveAirWarning(airData);
  const airGradeColor = resolveAirQualityGradeColor(airWarning?.grade ?? dustGrade);
  const dustAlert = resolveDustAlert(officialAlert, airData);
  const dustAlertColor = dustAlert ? getDustAlertColor(dustAlert.level) : null;

  const hasDustGrade = dustGrade !== '정보없음';
  // 미세먼지는 괜찮은데 통합지수만 나쁘면 미세먼지 등급 대신 '대기질 나쁨'이라고 쓴다
  const onlyOverallBad = !dustAlert && airWarning?.label === '대기질';

  if (!weather && !dustAlert && !airWarning && !(compact && hasDustGrade)) {
    if (!isLoading || compact) return null;
    return (
      <div className={themeClass('h-10 w-44 skeleton-neo', 'h-10 w-40 skeleton rounded-full')} />
    );
  }

  if (compact) {
    let pillStyle: { bg: string; text: string; border: string };
    let pillStyleNeo: { bg: string; text: string; border: string };

    if (hasPrecipitation) {
      pillStyle = { bg: 'bg-blue-50 dark:bg-blue-950/40', text: 'text-blue-700 dark:text-blue-300', border: 'border-blue-200 dark:border-blue-900' };
      pillStyleNeo = { bg: 'bg-[#88aaee]', text: 'text-black', border: 'border-black' };
    } else if (dustAlert?.level === '경보') {
      pillStyle = { bg: 'bg-red-50 dark:bg-red-950/40', text: 'text-red-700 dark:text-red-300', border: 'border-red-300 dark:border-red-900' };
      pillStyleNeo = { bg: 'bg-[#fca5a5]', text: 'text-black', border: 'border-black' };
    } else if (dustAlert?.level === '주의보') {
      pillStyle = { bg: 'bg-orange-50 dark:bg-orange-950/40', text: 'text-orange-700 dark:text-orange-300', border: 'border-orange-300 dark:border-orange-900' };
      pillStyleNeo = { bg: 'bg-[#facc15]', text: 'text-black', border: 'border-black' };
    } else if (airWarning) {
      const isVeryBad = airWarning.grade === '매우나쁨';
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
        `inline-flex flex-wrap max-w-full items-center gap-x-1.5 gap-y-0.5 px-3 py-1.5 rounded-[5px] border-2 ${pillStyleNeo.border} ${pillStyleNeo.bg} ${pillStyleNeo.text} text-xs font-black`,
        `inline-flex flex-wrap max-w-full items-center gap-x-1.5 gap-y-0.5 px-3 py-1.5 rounded-2xl border ${pillStyle.border} ${pillStyle.bg} ${pillStyle.text} text-xs font-semibold`
      )}>
        {weather && (
          <>
            <AnimatedWeatherIcon sky={weather.sky} rainfall={weather.rainfall} size={16} />
            <span>{Math.round(weather.temperature)}°C</span>
            {weather.sky && <span className={themeClass('opacity-70', 'opacity-70')}>{weather.sky}</span>}
          </>
        )}
        {(hasDustGrade || onlyOverallBad) && (
          <>
            {weather && <span className={themeClass('opacity-40', 'opacity-30')}>·</span>}
            <span className="text-sm leading-none">{resolveAirQualityGradeColor(onlyOverallBad ? airWarning.grade : dustGrade).icon}</span>
            <span>{onlyOverallBad ? `대기질 ${airWarning.grade}` : dustGrade}</span>
            {!dustAlert && !onlyOverallBad && airData!.pm25 !== null && (
              <span>{airData!.pm25}</span>
            )}
          </>
        )}
        {dustAlert && (
          <span className={themeClass('font-black', 'font-bold')}>
            {dustAlert.label}
          </span>
        )}
      </span>
    );
  }

  return (
    <div className="flex items-center gap-2 flex-wrap">
      {weather && (
        <div
          className={themeClass(
            'inline-flex items-center gap-2 px-3 py-2 bg-white dark:bg-slate-800 border-2 border-black dark:border-slate-700 rounded-[5px] shadow-[3px_3px_0px_0px_#000] dark:shadow-[3px_3px_0px_0px_#f1f3f8]',
            'inline-flex items-center gap-2 px-3 py-2 bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-full'
          )}
        >
          <AnimatedWeatherIcon sky={weather.sky} rainfall={weather.rainfall} size={18} />
          <span className={themeClass('text-sm font-black text-black dark:text-slate-100', 'text-sm font-semibold text-gray-800 dark:text-slate-200')}>
            {Math.round(weather.temperature)}°C
          </span>
          {hasPrecipitation && (
            <span className={themeClass('text-xs font-bold text-black/80 dark:text-slate-300', 'text-xs text-gray-500 dark:text-slate-400')}>
              강수 {weather.rainfall ?? 0}mm
            </span>
          )}
        </div>
      )}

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

      {dustAlertColor && dustAlert && (
        <span
          className={themeClass(
            `inline-flex items-center gap-1 px-2.5 py-1 text-xs font-black uppercase ${dustAlertColor.bgNeo} ${dustAlertColor.textNeo} border-2 ${dustAlertColor.borderNeo} rounded-[5px]`,
            `inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold ${dustAlertColor.bg} ${dustAlertColor.text} rounded-full border ${dustAlertColor.border}`
          )}
        >
          {dustAlertColor.icon} {dustAlert.label}
        </span>
      )}

      {airWarning && !dustAlert && (
        <span
          className={themeClass(
            `inline-flex items-center gap-1 px-2.5 py-1 text-xs font-black uppercase ${airGradeColor.bgNeo} ${airGradeColor.textNeo} border-2 border-black rounded-[5px]`,
            `inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold ${airGradeColor.bg} ${airGradeColor.text} rounded-full border border-current/20`
          )}
        >
          {airGradeColor.icon} {airWarning.label} {airWarning.grade}
          {!onlyOverallBad && airData!.pm25 !== null && (
            <span className={themeClass('', resolvePmColor('pm25', airData!.pm25))}>
              · PM2.5 {airData!.pm25}
            </span>
          )}
        </span>
      )}
    </div>
  );
}
