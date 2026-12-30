import { getKSTComponents, getKSTDateString, parseKST } from '@/lib/date';

const API_KEY = process.env.LIVING_WEATHER_API_KEY;
const BASE_URL = 'https://apis.data.go.kr/1360000/LivingWthrIdxServiceV5';
const REQUEST_TIMEOUT_MS = 8_000;
const HOUR_MS = 60 * 60 * 1000;
const CACHE_TTL_MS = 3 * HOUR_MS; // API 갱신 주기
const MAX_STALE_MS = 24 * HOUR_MS; // 장애가 길어지면 옛 예보 대신 아무것도 보여주지 않는다

// 서울 25개 구 → 10자리 행정구역코드
const DISTRICT_AREA_CODES: Record<string, string> = {
  '강남구': '1168000000',
  '강동구': '1174000000',
  '강북구': '1130500000',
  '강서구': '1150000000',
  '관악구': '1162000000',
  '광진구': '1121500000',
  '구로구': '1153000000',
  '금천구': '1154500000',
  '노원구': '1135000000',
  '도봉구': '1132000000',
  '동대문구': '1123000000',
  '동작구': '1159000000',
  '마포구': '1144000000',
  '서대문구': '1141000000',
  '서초구': '1165000000',
  '성동구': '1120000000',
  '성북구': '1129000000',
  '송파구': '1171000000',
  '양천구': '1147000000',
  '영등포구': '1156000000',
  '용산구': '1117000000',
  '은평구': '1138000000',
  '종로구': '1111000000',
  '중구': '1114000000',
  '중랑구': '1126000000',
};

export function getAreaCode(districtNameKo: string): string | null {
  return DISTRICT_AREA_CODES[districtNameKo] ?? null;
}

interface KmaApiResponse<T> {
  response: {
    header: { resultCode: string; resultMsg: string };
    body?: {
      dataType: string;
      items: { item: T[] };
      pageNo: number;
      numOfRows: number;
      totalCount: number;
    };
  };
}

interface IndexItem {
  code: string;
  areaNo: string;
  /** 발표 시각(KST) YYYYMMDDHH. h3은 3시간 뒤 값이다. */
  date: string;
  [key: string]: string;
}

export interface HourlyIndex {
  hoursFromBase: number;
  value: number | null;
}

export interface UVForecast {
  areaNo: string;
  date: string;
  hourly: HourlyIndex[];
  todayMax: number;
  tomorrowMax: number;
  dayAfterMax: number;
}

export interface AirDiffusionForecast {
  areaNo: string;
  date: string;
  hourly: HourlyIndex[];
  currentLevel: number | null;
  currentLabel: string;
}

export interface LivingWeatherData {
  uv: UVForecast | null;
  airDiffusion: AirDiffusionForecast | null;
  updatedAt: string;
}

const cache = new Map<string, { item: IndexItem; timestamp: number }>();

function parseHourlyValues(item: Record<string, string>, maxHour: number): HourlyIndex[] {
  const result: HourlyIndex[] = [];
  for (let h = 0; h <= maxHour; h += 3) {
    const raw = item[`h${h}`];
    const value = raw !== undefined && raw !== '' ? Number.parseInt(raw, 10) : null;
    result.push({ hoursFromBase: h, value: Number.isFinite(value) ? value : null });
  }
  return result;
}

function announcedAt(date: string): number {
  return parseKST(`${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6, 8)}T${date.slice(8, 10)}:00`).getTime();
}

/** 발표 시각과 관계없이 한국 날짜로 오늘·내일·모레를 나눈다. */
function computeMaxByDay(hourly: HourlyIndex[], base: number, now: number): { todayMax: number; tomorrowMax: number; dayAfterMax: number } {
  const maxOn = (daysAhead: number) => {
    const day = getKSTDateString(new Date(now + daysAhead * 24 * HOUR_MS));
    return Math.max(0, ...hourly
      .filter((h) => getKSTDateString(new Date(base + h.hoursFromBase * HOUR_MS)) === day)
      .map((h) => h.value ?? 0));
  };
  return { todayMax: maxOn(0), tomorrowMax: maxOn(1), dayAfterMax: maxOn(2) };
}

/** 지금과 가장 가까운 시각의 값. */
function valueNearNow(hourly: HourlyIndex[], base: number, now: number): number | null {
  const distance = (h: HourlyIndex) => Math.abs(base + h.hoursFromBase * HOUR_MS - now);
  const known = hourly.filter((h) => h.value !== null);
  return known.length ? known.reduce((a, b) => (distance(b) < distance(a) ? b : a)).value : null;
}

function resolveAirDiffusionLabel(value: number | null): string {
  if (value === null) return '정보없음';
  if (value >= 100) return '매우높음';
  if (value >= 75) return '높음';
  if (value >= 50) return '보통';
  return '낮음';
}

async function fetchApi(endpoint: string, areaNo: string): Promise<IndexItem[] | null> {
  if (!API_KEY) {
    console.error('LIVING_WEATHER_API_KEY is missing');
    return null;
  }

  const params = new URLSearchParams({
    serviceKey: API_KEY,
    areaNo,
    // 아직 발표 전인 시각을 보내도 API가 가장 최근 발표분을 돌려준다.
    time: getKSTDateString().replaceAll('-', '') + String(getKSTComponents().hours).padStart(2, '0'),
    dataType: 'JSON',
    pageNo: '1',
    numOfRows: '10',
  });

  const url = `${BASE_URL}${endpoint}?${params.toString()}`;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const res = await fetch(url, { cache: 'no-store', signal: controller.signal });
    if (!res.ok) {
      throw new Error(`Living weather API HTTP ${res.status}`);
    }

    const json: KmaApiResponse<IndexItem> = await res.json();

    if (json.response.header.resultCode === '03') {
      // NO_DATA — e.g. seasonal service not available
      return [];
    }

    if (json.response.header.resultCode !== '00') {
      throw new Error(`Living weather API error: ${json.response.header.resultCode} - ${json.response.header.resultMsg}`);
    }

    return json.response.body?.items?.item ?? [];
  } finally {
    clearTimeout(timeoutId);
  }
}

/** 지수 하나를 가져온다. 실패하면 하루 안에 받은 값을 쓰고, 없으면 null. */
async function getIndex(endpoint: string, areaNo: string): Promise<IndexItem | null> {
  const key = `${endpoint}|${areaNo}`;
  const cached = cache.get(key);
  if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) return cached.item;

  try {
    const item = (await fetchApi(endpoint, areaNo))?.[0];
    if (item) {
      cache.set(key, { item, timestamp: Date.now() });
      return item;
    }
  } catch (error) {
    console.error('Living weather API fetch failed:', error);
  }
  return cached && Date.now() - cached.timestamp < MAX_STALE_MS ? cached.item : null;
}

export async function getLivingWeatherData(districtNameKo: string): Promise<LivingWeatherData> {
  const areaNo = getAreaCode(districtNameKo);
  const [uvItem, airItem] = areaNo
    ? await Promise.all([getIndex('/getUVIdxV5', areaNo), getIndex('/getAirDiffusionIdxV5', areaNo)])
    : [null, null];
  const now = Date.now();

  let uv: UVForecast | null = null;
  if (uvItem) {
    const hourly = parseHourlyValues(uvItem, 75);
    uv = { areaNo: uvItem.areaNo, date: uvItem.date, hourly, ...computeMaxByDay(hourly, announcedAt(uvItem.date), now) };
  }

  let airDiffusion: AirDiffusionForecast | null = null;
  if (airItem) {
    const hourly = parseHourlyValues(airItem, 78);
    const currentLevel = valueNearNow(hourly, announcedAt(airItem.date), now);
    airDiffusion = { areaNo: airItem.areaNo, date: airItem.date, hourly, currentLevel, currentLabel: resolveAirDiffusionLabel(currentLevel) };
  }

  return { uv, airDiffusion, updatedAt: new Date(now).toISOString() };
}
