import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const { load } = vi.hoisted(() => ({ load: vi.fn() }));
vi.mock('@/lib/livingWeatherApi', () => ({ getLivingWeatherData: load }));
vi.mock('@/lib/rateLimit', () => ({ createRateLimiter: () => async () => ({ success: true }) }));
import { GET } from './route';

const cacheHeader = async () => (await GET(new NextRequest('http://x/api/living-weather?district=강남구'))).headers.get('Cache-Control');
beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); load.mockResolvedValue({ uv: {}, airDiffusion: {} }); });
afterEach(() => vi.useRealTimers());

it('is cached for an hour during the day', async () => {
  vi.setSystemTime(new Date('2026-12-30T03:00:00Z'));
  expect(await cacheHeader()).toBe('public, s-maxage=3600, stale-while-revalidate=7200');
});
it('never lives past midnight KST, because it says 오늘 and 내일', async () => {
  vi.setSystemTime(new Date('2026-12-30T14:50:00Z')); // 23:50 KST
  expect(await cacheHeader()).toBe('public, s-maxage=600, stale-while-revalidate=0');
});
it('is retried soon when an index is missing', async () => {
  vi.setSystemTime(new Date('2026-12-30T03:00:00Z'));
  load.mockResolvedValue({ uv: null, airDiffusion: {} });
  expect(await cacheHeader()).toBe('public, s-maxage=60');
});
