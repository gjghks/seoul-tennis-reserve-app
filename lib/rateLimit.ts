import { NextRequest, NextResponse } from 'next/server';

type RateLimitEntry = {
  count: number;
  resetTime: number;
};

type RateLimitOptions = {
  windowMs: number;
  maxRequests: number;
};

type RateLimitResult = {
  success: boolean;
  remaining: number;
  resetTime: number;
};

const CLEANUP_INTERVAL_MS = 60_000;

function getClientIp(request: NextRequest): string {
  // Behind Cloudflare (self-hosted via Tunnel) the edge sets cf-connecting-ip to the real
  // client and only *appends* to a client-supplied x-forwarded-for, whose first hop is
  // therefore spoofable. Prefer the Cloudflare header; XFF remains the fallback (Vercel/dev).
  const cfConnectingIp = request.headers.get('cf-connecting-ip')?.trim();
  if (cfConnectingIp) {
    return cfConnectingIp;
  }

  const forwardedFor = request.headers.get('x-forwarded-for');
  if (forwardedFor) {
    const firstIp = forwardedFor.split(',')[0]?.trim();
    if (firstIp) {
      return firstIp;
    }
  }

  const requestWithIp = request as NextRequest & { ip?: string };
  if (requestWithIp.ip) {
    return requestWithIp.ip;
  }

  return 'unknown';
}

export function createRateLimiter(options: RateLimitOptions) {
  const { windowMs, maxRequests } = options;

  if (windowMs <= 0 || maxRequests <= 0) {
    throw new Error('windowMs and maxRequests must be greater than 0.');
  }

  const store = new Map<string, RateLimitEntry>();
  const refillRatePerMs = maxRequests / windowMs;

  const cleanupInterval = setInterval(() => {
    const now = Date.now();

    for (const [key, entry] of store.entries()) {
      const elapsed = now - entry.resetTime;
      const decayedCount = Math.max(0, entry.count - elapsed * refillRatePerMs);

      if (decayedCount <= 0 && elapsed >= windowMs) {
        store.delete(key);
      }
    }
  }, CLEANUP_INTERVAL_MS);

  cleanupInterval.unref?.();

  return async (request: NextRequest): Promise<RateLimitResult> => {
    const now = Date.now();
    const ip = getClientIp(request);
    const key = `${request.method}:${request.nextUrl.pathname}:${ip}`;

    const existing = store.get(key);
    const currentCount = existing
      ? Math.max(0, existing.count - (now - existing.resetTime) * refillRatePerMs)
      : 0;

    const nextCount = currentCount + 1;

    if (nextCount > maxRequests) {
      const waitMs = Math.ceil((nextCount - maxRequests) / refillRatePerMs);

      store.set(key, {
        count: currentCount,
        resetTime: now,
      });

      return {
        success: false,
        remaining: 0,
        resetTime: now + waitMs,
      };
    }

    store.set(key, {
      count: nextCount,
      resetTime: now,
    });

    return {
      success: true,
      remaining: Math.max(0, Math.floor(maxRequests - nextCount)),
      resetTime: now + Math.ceil(nextCount / refillRatePerMs),
    };
  };
}

export function rateLimitResponse(result: RateLimitResult): NextResponse {
  return NextResponse.json(
    { error: '요청이 너무 많습니다. 잠시 후 다시 시도해주세요.' },
    { status: 429, headers: { 'Retry-After': String(Math.max(1, Math.ceil((result.resetTime - Date.now()) / 1000))) } }
  );
}
