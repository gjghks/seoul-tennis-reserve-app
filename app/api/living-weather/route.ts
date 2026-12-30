import { NextRequest, NextResponse } from 'next/server';
import { getKSTComponents } from '@/lib/date';
import { createRateLimiter } from '@/lib/rateLimit';
import { getLivingWeatherData, type LivingWeatherData } from '@/lib/livingWeatherApi';

const EMPTY_RESPONSE: LivingWeatherData = {
  uv: null,
  airDiffusion: null,
  updatedAt: new Date().toISOString(),
};

// 응답에 '오늘·내일'이 들어 있으므로 한국 시간 자정을 넘겨 캐시하지 않는다. 빠진 값이 있으면 곧 다시 받는다.
function cacheControl(data: LivingWeatherData): string {
  if (!data.uv || !data.airDiffusion) return 'public, s-maxage=60';
  const { hours, minutes } = getKSTComponents();
  const untilMidnight = (24 * 60 - hours * 60 - minutes) * 60;
  const maxAge = Math.min(3600, untilMidnight);
  return `public, s-maxage=${maxAge}, stale-while-revalidate=${Math.min(7200, untilMidnight - maxAge)}`;
}

const limiter = createRateLimiter({ windowMs: 60_000, maxRequests: 30 });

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

  const district = request.nextUrl.searchParams.get('district');
  if (!district) {
    return NextResponse.json(EMPTY_RESPONSE);
  }

  try {
    const data = await getLivingWeatherData(district);
    return NextResponse.json(data, {
      headers: { 'Cache-Control': cacheControl(data) },
    });
  } catch {
    return NextResponse.json(EMPTY_RESPONSE);
  }
}
