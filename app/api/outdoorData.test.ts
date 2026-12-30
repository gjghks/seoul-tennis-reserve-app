// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('@/lib/rateLimit', () => ({ createRateLimiter: () => async () => ({ success: true, resetTime: 0 }) }));
vi.mock('next/cache', () => ({ unstable_cache: (fn: () => unknown) => fn }));

const fetchMock = vi.fn();
const get = async (path: string, route: string) => {
  const { GET } = await import(/* @vite-ignore */ `./${route}/route`);
  return (await GET(new NextRequest(`http://localhost/api/${path}`))) as Response;
};

beforeEach(() => {
  vi.resetModules();
  vi.stubGlobal('fetch', fetchMock.mockReset().mockRejectedValue(new Error('down')));
  for (const key of ['AIRKOREA_API_KEY', 'SEOUL_AIR_QUALITY_KEY', 'SEOUL_OPEN_DATA_KEY', 'WEATHER_API_KEY']) vi.stubEnv(key, 'k');
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it.each(['dust-alert', 'air-quality'])('%s caches a failed lookup only briefly', async (route) => {
  const res = await get(route, route);
  expect(res.status).toBe(200);
  expect(res.headers.get('Cache-Control')).toContain('s-maxage=300,');
});

it.each(['nx=60.001&ny=127', 'nx=060&ny=127', 'nx=1&ny=127', 'nx=60&ny=999', 'nx=60'])('weather never calls the KMA for %s', async (query) => {
  expect(await (await get(`weather?${query}`, 'weather')).json()).toMatchObject({ temperature: null });
  expect(fetchMock).not.toHaveBeenCalled();
});

it('weather calls the KMA for a Seoul grid cell', async () => {
  await get('weather?nx=60&ny=127', 'weather');
  expect(fetchMock).toHaveBeenCalled();
});

it('city-data rejects an unknown area without calling Seoul', async () => {
  expect((await get(`city-data?area=${encodeURIComponent('없는 곳')}`, 'city-data')).status).toBe(400);
  expect(fetchMock).not.toHaveBeenCalled();
});

it('city-data knows the area the home page asks for', async () => {
  const { getAreaByName } = await import('@/lib/seoulCityDataApi');
  expect(getAreaByName(decodeURIComponent('%EA%B4%91%ED%99%94%EB%AC%B8%C2%B7%EB%8D%95%EC%88%98%EA%B6%81'))).not.toBeNull();
});
