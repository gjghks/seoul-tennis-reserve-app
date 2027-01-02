'use client';

import { resolveUvLabel } from '@/lib/utils/uv';
import useSWR from 'swr';
import { useThemeClass } from '@/lib/cn';
import { precipitationKind, resolveCurrentSky } from '@/lib/utils/sky';
import { AnimatedWeatherIcon } from '@/components/icons/weather';
import type { AirQualityData } from '@/lib/airQualityApi';
import { resolveAirQualityGradeColor, isAirQualityBad, resolvePmColorLight, resolveDustAlert } from '@/lib/airQualityApi';
import { useDustAlert, useKmaWeather } from './useWeatherData';

interface HomeWeatherCardProps {
  nx: number;
  ny: number;
}

const airFetcher = async (url: string): Promise<AirQualityData> => {
  const response = await fetch(url);
  if (!response.ok) throw new Error('Failed to fetch air quality');
  return response.json();
};

interface CityWeatherData {
  area: string;
  weather: {
    temp: number | null;
    sensibleTemp: number | null;
    humidity: number | null;
    windSpeed: number | null;
    uvIndex: number | null;
    sunrise: string;
    sunset: string;
    pcpMsg: string;
    weatherTime?: string;
    precipType?: string;
    forecast24h?: { time: string; sky: string }[];
  } | null;
}

const cityDataFetcher = async (url: string): Promise<CityWeatherData> => {
  const response = await fetch(url);
  if (!response.ok) throw new Error('Failed to fetch city data');
  return response.json();
};

function resolveTennisMessage(
  sky: string | null,
  rainfall: number | null,
  temperature: number,
  airGrade?: string,
  dustAlert?: ReturnType<typeof resolveDustAlert>
): string {
  const kind = precipitationKind(sky);

  if (kind === 'snow') return '눈이 와요. 실내 코트를 확인해보세요';
  if (kind === 'rain' || (rainfall ?? 0) > 0) return '우천 시 실내 코트를 확인해보세요';
  if (dustAlert) return `${dustAlert.label}! ${dustAlert.level === '경보' ? '야외 활동을 자제하세요' : '실내 코트를 추천합니다'}`;
  if (airGrade && isAirQualityBad(airGrade)) return '미세먼지 주의! 실내 코트를 추천합니다';
  if (temperature < 0) return '기온이 낮아요. 방한 준비를 하세요';
  if (temperature > 33) return '무더위 주의! 충분한 수분을 섭취하세요';
  if (sky === '맑음' && temperature >= 5 && temperature <= 30) return '테니스 하기 좋은 날씨예요!';
  return '오늘의 테니스장을 확인해보세요';
}

export default function HomeWeatherCard({ nx, ny }: HomeWeatherCardProps) {
  const themeClass = useThemeClass();

  const { data, isLoading } = useKmaWeather(nx, ny);

  const { data: airData } = useSWR<AirQualityData>(
    '/api/air-quality',
    airFetcher,
    {
      revalidateOnFocus: false,
      revalidateOnReconnect: true,
      refreshInterval: 30 * 60 * 1000,
      dedupingInterval: 30 * 60 * 1000,
      keepPreviousData: true,
    }
  );

  const officialAlert = useDustAlert();

  const { data: cityWeather, isLoading: isCityWeatherLoading } = useSWR<CityWeatherData>(
    '/api/city-data?area=%EA%B4%91%ED%99%94%EB%AC%B8%C2%B7%EB%8D%95%EC%88%98%EA%B6%81&fields=weather',
    cityDataFetcher,
    {
      revalidateOnFocus: false,
      revalidateOnReconnect: true,
      refreshInterval: 10 * 60 * 1000,
      dedupingInterval: 10 * 60 * 1000,
      keepPreviousData: true,
    }
  );

  // 기상청 기온이 없으면 서울시 도시데이터로 대신한다
  const cw = cityWeather?.weather;
  const kma = data && data.temperature !== null ? data : null;
  const temperature = kma?.temperature ?? cw?.temp ?? null;

  if (temperature === null) {
    if (!isLoading && !isCityWeatherLoading) return null;
    return (
      <div className={themeClass(
        'mt-3 bg-black/15 backdrop-blur-sm rounded-[5px] border border-white/20 px-3 py-2.5 min-h-[68px]',
        'mt-3 bg-white/15 backdrop-blur-sm rounded-lg border border-white/20 px-3 py-2.5 min-h-[68px]'
      )}>
        <div className="h-5 w-48 rounded skeleton-light" />
        <div className="h-3 w-64 rounded skeleton-light mt-2" />
      </div>
    );
  }

  const temp = Math.round(temperature);
  const { humidity, windSpeed } = kma ?? cw!;
  const rainfall = kma?.rainfall ?? null;
  const dustAlert = resolveDustAlert(officialAlert, airData);
  const sky = resolveCurrentSky(kma?.sky, rainfall, cw);
  const isRainOrSnow = precipitationKind(sky) !== null || (rainfall ?? 0) > 0;
  const message = resolveTennisMessage(sky, rainfall, temperature, airData?.grade, dustAlert);

  const sensibleTemp = cw?.sensibleTemp;
  const showSensible = sensibleTemp != null && Math.abs(sensibleTemp - temperature) >= 2;

  const details: string[] = [];
  if (showSensible) details.push(`체감 ${Math.round(sensibleTemp)}°C`);
  if (humidity !== null) details.push(`습도 ${humidity}%`);
  if (windSpeed !== null) details.push(`바람 ${windSpeed}m/s`);
  if (rainfall !== null && rainfall > 0) details.push(`강수 ${rainfall}mm`);

  const airGradeColor = airData?.grade ? resolveAirQualityGradeColor(airData.grade) : null;

  return (
    <div className={themeClass(
      'mt-3 bg-black/15 backdrop-blur-sm rounded-[5px] border border-white/20 px-3 py-2.5',
      'mt-3 bg-white/15 backdrop-blur-sm rounded-lg border border-white/20 px-3 py-2.5'
    )}>
      <div className="flex items-center gap-2.5">
        <AnimatedWeatherIcon sky={sky} rainfall={rainfall} size={20} />
        <div className="flex-1 min-w-0">
          <div className="flex items-baseline gap-1.5 flex-wrap">
            <span className={themeClass(
              'text-lg font-black text-white',
              'text-lg font-bold text-white'
            )}>
              {temp}°C
            </span>
            {sky && (
              <span className="text-sm font-medium text-white/80">
                {sky}
              </span>
            )}
            {details.length > 0 && (
              <span className="text-xs text-white/70">
                {details.join(' · ')}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2 mt-0.5">
            <p className={themeClass(
              'text-xs font-bold text-white/70',
              'text-xs text-white/70'
            )}>
              {message}
            </p>
          </div>
        </div>
        {airData && airData.grade !== '정보없음' && airGradeColor && (() => {
          const gradeBg: Record<string, string> = {
            '좋음': 'bg-blue-500/20 border-blue-400/30',
            '보통': 'bg-green-500/20 border-green-400/30',
            '나쁨': 'bg-orange-500/25 border-orange-400/30',
            '매우나쁨': 'bg-red-500/25 border-red-400/30',
          };
          const gradeText: Record<string, string> = {
            '좋음': 'text-blue-300',
            '보통': 'text-green-300',
            '나쁨': 'text-orange-300',
            '매우나쁨': 'text-red-300',
          };
          const bg = gradeBg[airData.grade] ?? 'bg-white/15 border-white/20';
          const txt = gradeText[airData.grade] ?? 'text-white';

          return (
            <div className={themeClass(
              `shrink-0 flex items-center gap-1.5 px-2 py-1 rounded-[5px] border ${bg}`,
              `shrink-0 flex items-center gap-1.5 px-2 py-1 rounded-md border ${bg}`
            )}>
              <span className="text-sm leading-none">{airGradeColor.icon}</span>
              <div>
                <span className="text-[10px] text-white/70 block leading-tight">미세먼지</span>
                <span className={themeClass(
                  `text-xs font-black ${txt}`,
                  `text-xs font-semibold ${txt}`
                )}>
                  {airData.grade}
                </span>
                {airData.pm25 !== null && (
                  <span className={`text-[10px] ml-1 ${resolvePmColorLight('pm25', airData.pm25)}`}>
                    PM2.5 {airData.pm25}
                  </span>
                )}
                {dustAlert && (
                  <span className={`text-[10px] ml-1 font-bold ${dustAlert.level === '경보' ? 'text-red-300' : 'text-orange-300'}`}>
                    {dustAlert.status}
                  </span>
                )}
              </div>
            </div>
          );
        })()}
      </div>
      {cw && (cw.sunrise || cw.uvIndex !== null) && (
        <div className="flex items-center gap-2 mt-1.5 flex-wrap">
          {cw.sunrise && cw.sunset && (
            <span className="text-[11px] text-white/50">
              🌅 {cw.sunrise} · 🌇 {cw.sunset}
            </span>
          )}
          {cw.uvIndex !== null && cw.uvIndex >= 3 && (
            <span className="text-[11px] text-white/50">
              {`☀️ 자외선 ${resolveUvLabel(cw.uvIndex)} (${cw.uvIndex})`}
            </span>
          )}
          {!isRainOrSnow && cw.pcpMsg && (
            <span className="text-[11px] text-white/40">
              {cw.pcpMsg}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
