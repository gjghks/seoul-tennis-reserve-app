import { NextRequest, NextResponse } from 'next/server';
import { createRateLimiter } from '@/lib/rateLimit';
import { getSeoulDustAlertStatus, type SeoulDustAlertStatus } from '@/lib/airkoreaApi';

const emptyResponse = (): SeoulDustAlertStatus => ({
  hasAlert: false,
  alerts: [],
  highestLevel: null,
  highestItemCode: null,
  highestValue: null,
  updatedAt: new Date().toISOString(),
});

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

  try {
    const data = await getSeoulDustAlertStatus();
    // 서버가 30분 동안 기억하므로 CDN에는 짧게 둔다. 길게 두면 해제된 경보가 더 오래 남는다.
    return NextResponse.json(data, {
      headers: { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600' },
    });
  } catch (error) {
    console.error('Dust alert unavailable:', error);
    return NextResponse.json(emptyResponse(), {
      headers: { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600' },
    });
  }
}
