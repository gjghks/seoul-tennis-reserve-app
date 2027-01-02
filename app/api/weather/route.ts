import { NextRequest, NextResponse } from 'next/server';
import { unstable_cache } from 'next/cache';
import { createRateLimiter } from '@/lib/rateLimit';
import { getKSTComponents, getKSTDateString } from '@/lib/date';

type WeatherPayload = {
  temperature: number | null;
  humidity: number | null;
  rainfall: number | null;
  windSpeed: number | null;
  sky: string | null;
};

interface KmaItem {
  category: string;
  obsrValue: string;
}

interface KmaFcstItem {
  category: string;
  fcstDate: string;
  fcstTime: string;
  fcstValue: string;
}

interface KmaResponse {
  response?: {
    body?: {
      items?: {
        item?: KmaItem[];
      };
    };
  };
}

interface KmaFcstResponse {
  response?: {
    body?: {
      items?: {
        item?: KmaFcstItem[];
      };
    };
  };
}

const CACHE_TTL = 30 * 60;
/** 갱신이 계속 실패해도 unstable_cache는 옛 값을 기한 없이 돌려준다. 이보다 오래된 값은 쓰지 않는다. */
const MAX_AGE_MS = 2 * 60 * 60 * 1000;
/** 기상청 호출이 실패한 격자는 이 시간 동안 다시 부르지 않는다. */
const RETRY_AFTER_MS = 60 * 1000;
/** 기상청이 응답하지 않을 때 기다리는 시간. 하늘 상태는 없어도 되므로 기온을 오래 붙잡지 않게 짧게 둔다. */
const REQUEST_TIMEOUT_MS = 8_000;
const SKY_TIMEOUT_MS = 3_000;
const failedAt = new Map<string, number>();
const limiter = createRateLimiter({ windowMs: 60_000, maxRequests: 60 });

const EMPTY_WEATHER: WeatherPayload = {
  temperature: null,
  humidity: null,
  rainfall: null,
  windSpeed: null,
  sky: null,
};

/** 관측·예보 자료는 매시 45분 이후에야 그 시각 자료를 쓸 수 있어, 그 전에는 한 시간 전을 쓴다. */
function toBaseDateHour() {
  const now = new Date();
  const base = getKSTComponents(now).minutes < 45 ? new Date(now.getTime() - 60 * 60 * 1000) : now;
  return {
    baseDate: getKSTDateString(base).replaceAll('-', ''),
    baseHour: String(getKSTComponents(base).hours).padStart(2, '0'),
  };
}

/** 초단기실황 base_time: 매시 정각 발표, 약 40분 후 제공 */
function toNcstBaseDateTime() {
  const { baseDate, baseHour } = toBaseDateHour();
  return { baseDate, baseTime: `${baseHour}00` };
}

/** 초단기예보 base_time: 매시 30분 생성, 약 45분 후 제공 */
function toFcstBaseDateTime() {
  const { baseDate, baseHour } = toBaseDateHour();
  return { baseDate, baseTime: `${baseHour}30` };
}

function parseNumeric(value?: string): number | null {
  if (!value) {
    return null;
  }

  const normalized = value.trim();
  if (!normalized || normalized === '강수없음') {
    return 0;
  }

  const parsed = Number.parseFloat(normalized.replace(/[^\d.-]/g, ''));
  // 기상청은 관측하지 못한 값을 -999나 -998.9처럼 보낸다.
  return Number.isFinite(parsed) && Math.abs(parsed) < 900 ? parsed : null;
}

/** PTY(강수형태) → 강수 문자열. PTY=0이면 null (강수 없음 ≠ 맑음) */
function resolvePrecipitation(pty?: string): string | null {
  switch (pty) {
    case '1':
      return '비';
    case '2':
      return '비/눈';
    case '3':
      return '눈';
    case '4':
      return '소나기';
    case '5':
      return '비'; // 빗방울 (초단기실황 전용)
    case '6':
      return '비/눈'; // 빗방울눈날림 (초단기실황 전용)
    case '7':
      return '눈'; // 눈날림 (초단기실황 전용)
    default:
      return null;
  }
}

/** SKY(하늘상태) 코드 → 문자열 (초단기예보에서 제공) */
function resolveSkyCode(skyCode?: string): string | null {
  switch (skyCode) {
    case '1':
      return '맑음';
    case '3':
      return '구름많음';
    case '4':
      return '흐림';
    default:
      return null;
  }
}

/** PTY + SKY 조합으로 최종 sky 결정. 강수가 있으면 PTY 우선, 없으면 SKY 사용 */
function resolveSky(pty?: string, skyCode?: string): string | null {
  const precipitation = resolvePrecipitation(pty);
  if (precipitation) return precipitation;
  return resolveSkyCode(skyCode);
}

/** 초단기예보(getUltraSrtFcst)에서 가장 가까운 시간대의 SKY 값을 가져온다 */
async function fetchSkyFromForecast(
  nx: string,
  ny: string,
  weatherKey: string,
): Promise<string | null> {
  try {
    const { baseDate, baseTime } = toFcstBaseDateTime();
    const params = new URLSearchParams({
      pageNo: '1',
      numOfRows: '60',
      dataType: 'JSON',
      base_date: baseDate,
      base_time: baseTime,
      nx,
      ny,
      authKey: weatherKey,
    });

    const response = await fetch(
      `https://apihub.kma.go.kr/api/typ02/openApi/VilageFcstInfoService_2.0/getUltraSrtFcst?${params.toString()}`,
      { signal: AbortSignal.timeout(SKY_TIMEOUT_MS) },
    );

    if (!response.ok) return null;

    const data = (await response.json()) as KmaFcstResponse;
    const items = data.response?.body?.items?.item;
    if (!items || items.length === 0) return null;

    const skyItem = items
      .filter((item) => item.category === 'SKY')
      .sort((a, b) => {
        const timeA = `${a.fcstDate}${a.fcstTime}`;
        const timeB = `${b.fcstDate}${b.fcstTime}`;
        return timeA.localeCompare(timeB);
      })[0];

    return skyItem?.fcstValue ?? null;
  } catch {
    return null;
  }
}

// 실패는 던진다. 빈 값을 돌려주면 unstable_cache가 30분 동안 '날씨 없음'을 저장한다.
async function fetchWeatherData(nx: string, ny: string): Promise<WeatherPayload> {
  const load = () => loadWeather(nx, ny);
  const cached = await unstable_cache(load, [`weather-v2-${nx}-${ny}`], { revalidate: CACHE_TTL, tags: ['weather'] })();
  const { fetchedAt, ...weather } = cached;
  if (Date.now() - fetchedAt <= MAX_AGE_MS) return weather;

  const { fetchedAt: _fetchedAt, ...fresh } = await load();
  return fresh;
}

async function loadWeather(nx: string, ny: string): Promise<WeatherPayload & { fetchedAt: number }> {
  const cell = `${nx},${ny}`;
  if (Date.now() - (failedAt.get(cell) ?? 0) < RETRY_AFTER_MS) {
    throw new Error(`KMA lookup for ${cell} failed recently`);
  }
  try {
    const weatherKey = process.env.WEATHER_API_KEY;
    if (!weatherKey) {
      throw new Error('WEATHER_API_KEY is not set');
    }

    const { baseDate, baseTime } = toNcstBaseDateTime();
    const ncstParams = new URLSearchParams({
      pageNo: '1',
      numOfRows: '100',
      dataType: 'JSON',
      base_date: baseDate,
      base_time: baseTime,
      nx,
      ny,
      authKey: weatherKey,
    });

    const [ncstResponse, skyCode] = await Promise.all([
      fetch(
        `https://apihub.kma.go.kr/api/typ02/openApi/VilageFcstInfoService_2.0/getUltraSrtNcst?${ncstParams.toString()}`,
        { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) },
      ),
      fetchSkyFromForecast(nx, ny, weatherKey),
    ]);

    if (!ncstResponse.ok) {
      throw new Error(`[weather] KMA API returned HTTP ${ncstResponse.status} for nx=${nx}, ny=${ny}`);
    }

    const data = (await ncstResponse.json()) as KmaResponse;
    const items = data.response?.body?.items?.item;

    if (!items || items.length === 0) {
      throw new Error(`[weather] KMA API returned no items for nx=${nx}, ny=${ny} ${JSON.stringify(data).slice(0, 500)}`);
    }

    const itemMap = new Map(items.map((item) => [item.category, item.obsrValue]));

    const temperature = parseNumeric(itemMap.get('T1H'));
    if (temperature === null) {
      throw new Error(`[weather] KMA API has no temperature for nx=${nx}, ny=${ny}`);
    }

    return {
      temperature,
      humidity: parseNumeric(itemMap.get('REH')),
      rainfall: parseNumeric(itemMap.get('RN1')),
      windSpeed: parseNumeric(itemMap.get('WSD')),
      sky: resolveSky(itemMap.get('PTY'), skyCode ?? undefined),
      fetchedAt: Date.now(),
    };
  } catch (error) {
    failedAt.set(cell, Date.now());
    throw error;
  }
}

/** 서울과 바로 옆 지역의 격자만 받는다. 아무 값이나 받으면 값마다 기상청을 새로 호출하게 된다. */
function isSeoulGrid(nx: string | null, ny: string | null): boolean {
  const inRange = (value: string | null, min: number, max: number) =>
    /^[1-9]\d{1,2}$/.test(value ?? '') && Number(value) >= min && Number(value) <= max;
  return inRange(nx, 50, 70) && inRange(ny, 115, 137);
}

export async function GET(request: NextRequest) {
  const rateLimitResult = await limiter(request);
  if (!rateLimitResult.success) {
    return NextResponse.json(
      { error: '요청이 너무 많습니다. 잠시 후 다시 시도해주세요.' },
      {
        status: 429,
        headers: {
          'Retry-After': String(Math.ceil((rateLimitResult.resetTime - Date.now()) / 1000)),
        },
      }
    );
  }

  try {
    const { searchParams } = new URL(request.url);
    const nx = searchParams.get('nx');
    const ny = searchParams.get('ny');

    if (!isSeoulGrid(nx, ny)) {
      return NextResponse.json(EMPTY_WEATHER);
    }

    const payload = await fetchWeatherData(nx!, ny!);
    return NextResponse.json(payload);
  } catch (error) {
    console.error('[weather] Unexpected error:', error);
    return NextResponse.json(EMPTY_WEATHER);
  }
}
