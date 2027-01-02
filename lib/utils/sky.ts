import { getKSTComponents, parseKST } from '@/lib/date';

/** 강수 종류를 눈·비로 나눈다. '비/눈', '빗방울/눈날림'처럼 섞이면 눈으로 본다. */
export function precipitationKind(value: string | null | undefined): 'snow' | 'rain' | null {
  if (!value) return null;
  if (value.includes('눈')) return 'snow';
  return /비|빗|소나기/.test(value) ? 'rain' : null;
}

interface CitySky {
  weatherTime?: string | null;
  precipType?: string | null;
  forecast24h?: { time: string; sky: string }[];
}

const CITY_DATA_MAX_AGE_MS = 2 * 60 * 60 * 1000;

/** 예보 시각과 비교할 YYYYMMDDHH */
function kstHourKey(now: Date): string {
  const { year, month, day, hours } = getKSTComponents(now);
  return `${year}${[month, day, hours].map((n) => String(n).padStart(2, '0')).join('')}`;
}

/**
 * 지금 하늘 상태. 기상청 값이 없으면 서울시 도시데이터의 강수 종류, 이번 시간 이후 첫 예보 순으로 채운다.
 * 장애로 오래된 도시데이터는 쓰지 않고, 최근 강수가 관측됐는데 '맑음' 같은 말을 붙이지 않는다.
 */
export function resolveCurrentSky(
  kmaSky: string | null | undefined,
  rainfall: number | null | undefined,
  city: CitySky | null | undefined,
  now = new Date(),
): string | null {
  if (kmaSky) return kmaSky;
  if (!city?.weatherTime) return null;
  const age = now.getTime() - parseKST(city.weatherTime).getTime();
  if (!(age <= CITY_DATA_MAX_AGE_MS)) return null;

  if (precipitationKind(city.precipType)) return city.precipType!;
  if ((rainfall ?? 0) > 0) return null;

  const thisHour = kstHourKey(now);
  const sky = city.forecast24h?.find((f) => f.time.slice(0, 10) >= thisHour)?.sky;
  return sky && ['맑음', '구름많음', '흐림'].includes(sky) ? sky : null;
}

/**
 * 비·눈 안내. 서울시 문구는 몇 시간 뒤 예보와 어긋날 수 있어, 이번 시간 이후 예보에 비나 눈이 있으면 그 시각을 알린다.
 */
export function resolveRainOutlook(
  pcpMsg: string,
  forecast24h: { time: string; precipType?: string; rainChance?: number }[] | undefined,
  now = new Date(),
): string {
  const thisHour = kstHourKey(now);
  const wet = forecast24h?.find((f) => f.time.slice(0, 10) >= thisHour && precipitationKind(f.precipType));
  if (!wet) return pcpMsg;
  const day = wet.time.slice(0, 8) === thisHour.slice(0, 8) ? '' : '내일 ';
  return `${day}${Number(wet.time.slice(8, 10))}시부터 ${wet.precipType} 예보${wet.rainChance ? ` (${wet.rainChance}%)` : ''}`;
}

/** 시간별 예보 아이콘. 하늘 상태를 모르면 구름으로 지어내지 않는다. */
export function forecastIcon(sky?: string | null, precipType?: string | null): string {
  const kind = precipitationKind(precipType);
  if (kind) return kind === 'snow' ? '❄️' : '🌧️';
  return { 맑음: '☀️', 구름많음: '⛅', 흐림: '☁️' }[sky ?? ''] ?? '–';
}
