import { parseKST } from '@/lib/date';
import type { SeoulDustAlertStatus } from '@/lib/airkoreaApi';

const API_KEY = process.env.SEOUL_AIR_QUALITY_KEY || process.env.SEOUL_OPEN_DATA_KEY;
const BASE_URL = 'http://openAPI.seoul.go.kr:8088';
const REQUEST_TIMEOUT_MS = 8_000;
const CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes (data updates hourly)
/** 측정한 지 이보다 오래된 값은 지금 값처럼 보여주지 않는다. */
const MAX_AGE_MS = 3 * 60 * 60 * 1000;

export interface AirQualityData {
  district: string;       // 자치구명 (e.g. "강남구")
  grade: string;          // 통합대기환경지수 등급 (좋음/보통/나쁨/매우나쁨)
  cai: number | null;     // 통합대기환경지수
  pm10: number | null;    // 미세먼지 (μg/m³)
  pm25: number | null;    // 초미세먼지 (μg/m³)
  mainPollutant: string;  // 지수결정 물질 (e.g. "PM-2.5")
  measuredAt: string;     // 측정 시간 (e.g. "202602131000")
}

interface AirQualityCache {
  data: Map<string, AirQualityData>;
  timestamp: number;
}

let airQualityCache: AirQualityCache | null = null;

function isCacheFresh(): boolean {
  return !!airQualityCache && (Date.now() - airQualityCache.timestamp) < CACHE_TTL_MS;
}

function parseXmlTag(xml: string, tag: string): string {
  const match = xml.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`));
  return match ? match[1].trim() : '';
}

function parseNumericValue(value: string): number | null {
  if (!value || value === '점검중' || value === '-') return null;
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function parseXmlResponse(xml: string): Map<string, AirQualityData> {
  const result = new Map<string, AirQualityData>();

  const code = parseXmlTag(xml, 'CODE');
  if (code !== 'INFO-000') {
    console.error(`Air quality API error: ${code} - ${parseXmlTag(xml, 'MESSAGE')}`);
    return result;
  }

  const rows = xml.match(/<row>[\s\S]*?<\/row>/g) || [];

  for (const row of rows) {
    const district = parseXmlTag(row, 'MSRSTN_NM');
    if (!district) continue;

    result.set(district, {
      district,
      grade: parseXmlTag(row, 'CAI_GRD') || '정보없음',
      cai: parseNumericValue(parseXmlTag(row, 'CAI')),
      pm10: parseNumericValue(parseXmlTag(row, 'PM')),
      pm25: parseNumericValue(parseXmlTag(row, 'FPM')),
      mainPollutant: parseXmlTag(row, 'CRST_SBSTN'),
      measuredAt: parseXmlTag(row, 'MSRMT_YMD'),
    });
  }

  return result;
}

export function resolveAirQualityGradeColor(grade: string): {
  bg: string;
  text: string;
  bgNeo: string;
  textNeo: string;
  icon: string;
} {
  switch (grade) {
    case '좋음':
      return { bg: 'bg-blue-100', text: 'text-blue-700', bgNeo: 'bg-[#88aaee]', textNeo: 'text-black', icon: '😊' };
    case '보통':
      return { bg: 'bg-green-100', text: 'text-green-700', bgNeo: 'bg-[#a3e635]', textNeo: 'text-black', icon: '🙂' };
    case '나쁨':
      return { bg: 'bg-orange-100', text: 'text-orange-700', bgNeo: 'bg-[#facc15]', textNeo: 'text-black', icon: '😷' };
    case '매우나쁨':
      return { bg: 'bg-red-100', text: 'text-red-700', bgNeo: 'bg-[#fca5a5]', textNeo: 'text-black', icon: '🚫' };
    default:
      return { bg: 'bg-gray-100', text: 'text-gray-500', bgNeo: 'bg-gray-200', textNeo: 'text-black/50', icon: '❓' };
  }
}

export function resolvePmColor(type: 'pm25' | 'pm10', value: number): string {
  if (type === 'pm25') {
    if (value <= 15) return 'text-blue-500';
    if (value <= 35) return 'text-green-500';
    if (value <= 75) return 'text-orange-500';
    return 'text-red-500';
  }
  if (value <= 30) return 'text-blue-500';
  if (value <= 80) return 'text-green-500';
  if (value <= 150) return 'text-orange-500';
  return 'text-red-500';
}

export function resolvePmColorLight(type: 'pm25' | 'pm10', value: number): string {
  if (type === 'pm25') {
    if (value <= 15) return 'text-blue-300';
    if (value <= 35) return 'text-green-300';
    if (value <= 75) return 'text-orange-300';
    return 'text-red-300';
  }
  if (value <= 30) return 'text-blue-300';
  if (value <= 80) return 'text-green-300';
  if (value <= 150) return 'text-orange-300';
  return 'text-red-300';
}

export function resolvePmColorNeo(type: 'pm25' | 'pm10', value: number): string {
  if (type === 'pm25') {
    if (value <= 15) return 'text-[#3b82f6]';
    if (value <= 35) return 'text-[#16a34a]';
    if (value <= 75) return 'text-[#c2410c] dark:text-orange-400';
    return 'text-[#dc2626] dark:text-red-400';
  }
  if (value <= 30) return 'text-[#3b82f6]';
  if (value <= 80) return 'text-[#16a34a]';
  if (value <= 150) return 'text-[#c2410c] dark:text-orange-400';
  return 'text-[#dc2626] dark:text-red-400';
}

export function isAirQualityBad(grade: string): boolean {
  return grade === '나쁨' || grade === '매우나쁨';
}

/** 미세먼지 등급. PM10과 PM2.5 중 나쁜 쪽이며, 오존 등도 반영하는 통합지수 등급(grade)과 다를 수 있다. */
export function getDustGrade(air: Pick<AirQualityData, 'pm10' | 'pm25'> | undefined): string {
  const rank = (value: number | null | undefined, limits: number[]) =>
    value == null ? -1 : limits.filter((limit) => value > limit).length;
  const worst = Math.max(rank(air?.pm10, [30, 80, 150]), rank(air?.pm25, [15, 35, 75]));
  return ['좋음', '보통', '나쁨', '매우나쁨'][worst] ?? '정보없음';
}

/** 나쁜 공기 안내. 미세먼지가 나쁠 때만 미세먼지라고 하고, 통합지수만 나쁘면 '대기질'이라고 한다. */
export function resolveAirWarning(
  air: Pick<AirQualityData, 'grade' | 'pm10' | 'pm25'> | undefined,
): { label: '미세먼지' | '대기질'; grade: string; message: string } | null {
  const dustGrade = getDustGrade(air);
  if (isAirQualityBad(dustGrade)) return { label: '미세먼지', grade: dustGrade, message: '미세먼지 주의! 실내 코트를 추천합니다' };
  if (air && isAirQualityBad(air.grade)) return { label: '대기질', grade: air.grade, message: '대기질이 나빠요. 실내 코트를 추천합니다' };
  return null;
}

// ── 미세먼지 경보 기준 (서울시 공식 기준) ──────────────────────
// PM10 주의보: 150㎍/㎥ 이상 | 경보: 300㎍/㎥ 이상
// PM2.5 주의보: 75㎍/㎥ 이상 | 경보: 150㎍/㎥ 이상
// (실제 경보는 "2시간 이상 지속" 조건이 필요하나, 실시간 수치 기반으로 경보급 판별)

export type DustAlertLevel = null | '주의보' | '경보';

export function getDustAlertLevel(type: 'pm25' | 'pm10', value: number | null): DustAlertLevel {
  if (value === null) return null;
  if (type === 'pm25') {
    if (value >= 150) return '경보';
    if (value >= 75) return '주의보';
    return null;
  }
  if (value >= 300) return '경보';
  if (value >= 150) return '주의보';
  return null;
}

export function getOverallDustAlert(pm25: number | null, pm10: number | null): {
  level: DustAlertLevel;
  type: 'pm25' | 'pm10' | null;
  value: number | null;
} {
  const pm25Alert = getDustAlertLevel('pm25', pm25);
  const pm10Alert = getDustAlertLevel('pm10', pm10);

  const rank = (l: DustAlertLevel) => l === '경보' ? 2 : l === '주의보' ? 1 : 0;

  if (rank(pm25Alert) >= rank(pm10Alert) && pm25Alert) {
    return { level: pm25Alert, type: 'pm25', value: pm25 };
  }
  if (pm10Alert) {
    return { level: pm10Alert, type: 'pm10', value: pm10 };
  }
  return { level: null, type: null, value: null };
}

/**
 * 화면에 보여줄 미세먼지 경보. 공식 발령이 있으면 그 단계와 항목만 '발령 중'이라고 하고,
 * 없으면 측정값으로 본 단계를 '경보급'처럼 부른다.
 */
export function resolveDustAlert(
  official: SeoulDustAlertStatus | undefined,
  air: Pick<AirQualityData, 'pm10' | 'pm25'> | undefined,
): { level: '주의보' | '경보'; status: string; label: string } | null {
  const issued = official?.hasAlert ? official.highestLevel : null;
  const measured = getOverallDustAlert(air?.pm25 ?? null, air?.pm10 ?? null);
  const level = issued ?? measured.level;
  if (!level) return null;

  const isFine = issued ? official?.highestItemCode === 'PM25' : measured.type === 'pm25';
  const status = `${level}${issued ? ' 발령 중' : '급'}`;
  return { level, status, label: `${isFine ? '초미세먼지' : '미세먼지'} ${status}` };
}

export function getDustAlertColor(level: DustAlertLevel): {
  bg: string; text: string; border: string;
  bgNeo: string; textNeo: string; borderNeo: string;
  icon: string;
} {
  if (level === '경보') {
    return {
      bg: 'bg-red-50', text: 'text-red-700', border: 'border-red-300',
      bgNeo: 'bg-[#fca5a5]', textNeo: 'text-black', borderNeo: 'border-black',
      icon: '🚨',
    };
  }
  if (level === '주의보') {
    return {
      bg: 'bg-orange-50', text: 'text-orange-700', border: 'border-orange-300',
      bgNeo: 'bg-[#facc15]', textNeo: 'text-black', borderNeo: 'border-black',
      icon: '⚠️',
    };
  }
  return {
    bg: 'bg-gray-50', text: 'text-gray-500', border: 'border-gray-200',
    bgNeo: 'bg-gray-200', textNeo: 'text-black/50', borderNeo: 'border-black',
    icon: '',
  };
}

/** 측정 시각("202701011900")에서 지난 시간. 시각을 읽을 수 없으면 받아온 때부터 센다. */
function isRecent(reading: AirQualityData): boolean {
  const [, date, hour, minute] = reading.measuredAt.match(/^(\d{8})(\d{2})(\d{2})/) ?? [];
  const measured = date ? parseKST(`${date.replace(/(....)(..)/, '$1-$2-')} ${hour}:${minute}:00`).getTime() : Number.NaN;
  return Date.now() - (Number.isNaN(measured) ? airQualityCache?.timestamp ?? 0 : measured) <= MAX_AGE_MS;
}

async function fetchRecentAirQuality(): Promise<Map<string, AirQualityData>> {
  return new Map([...(await fetchAllAirQuality())].filter(([, reading]) => isRecent(reading)));
}

async function fetchAllAirQuality(): Promise<Map<string, AirQualityData>> {
  if (isCacheFresh()) {
    return airQualityCache!.data;
  }

  if (!API_KEY) {
    throw new Error('SEOUL_AIR_QUALITY_KEY / SEOUL_OPEN_DATA_KEY is missing');
  }

  const url = `${BASE_URL}/${API_KEY}/xml/ListAirQualityByDistrictService/1/25/`;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const res = await fetch(url, {
      cache: 'no-store',
      signal: controller.signal,
    });

    if (!res.ok) {
      throw new Error(`Air quality API HTTP ${res.status}`);
    }

    const xml = await res.text();
    const data = parseXmlResponse(xml);

    if (data.size === 0) throw new Error('Air quality API returned no rows');

    airQualityCache = { data, timestamp: Date.now() };
    return data;
  } catch (error) {
    console.error('Air quality API fetch failed:', error);

    if (airQualityCache) {
      console.warn('Serving stale air quality data from cache');
      return airQualityCache.data;
    }

    // 빈 결과로 바꾸면 '정보없음'이 정상 응답처럼 오래 캐시된다.
    throw error;
  } finally {
    clearTimeout(timeoutId);
  }
}

export async function getAirQualityByDistrict(district: string): Promise<AirQualityData | null> {
  const allData = await fetchRecentAirQuality();
  return allData.get(district) ?? null;
}

export async function getSeoulAverageAirQuality(): Promise<AirQualityData | null> {
  const allData = await fetchRecentAirQuality();
  if (allData.size === 0) return null;

  let totalCai = 0;
  let totalPm10 = 0;
  let totalPm25 = 0;
  let caiCount = 0;
  let pm10Count = 0;
  let pm25Count = 0;
  let worstGrade = '좋음';
  let measuredAt = '';

  const gradeRank: Record<string, number> = { '좋음': 0, '보통': 1, '나쁨': 2, '매우나쁨': 3 };

  for (const d of allData.values()) {
    if (d.cai !== null) { totalCai += d.cai; caiCount++; }
    if (d.pm10 !== null) { totalPm10 += d.pm10; pm10Count++; }
    if (d.pm25 !== null) { totalPm25 += d.pm25; pm25Count++; }
    if ((gradeRank[d.grade] ?? -1) > (gradeRank[worstGrade] ?? -1)) {
      worstGrade = d.grade;
    }
    if (!measuredAt && d.measuredAt) measuredAt = d.measuredAt;
  }

  const avgCai = caiCount > 0 ? Math.round(totalCai / caiCount) : null;
  let avgGrade: string;
  if (avgCai === null) {
    avgGrade = '정보없음';
  } else if (avgCai <= 50) {
    avgGrade = '좋음';
  } else if (avgCai <= 100) {
    avgGrade = '보통';
  } else if (avgCai <= 250) {
    avgGrade = '나쁨';
  } else {
    avgGrade = '매우나쁨';
  }

  return {
    district: '서울',
    grade: avgGrade,
    cai: avgCai,
    pm10: pm10Count > 0 ? Math.round(totalPm10 / pm10Count) : null,
    pm25: pm25Count > 0 ? Math.round(totalPm25 / pm25Count) : null,
    mainPollutant: '', // 평균에는 지수를 결정한 물질이 따로 없다
    measuredAt,
  };
}
