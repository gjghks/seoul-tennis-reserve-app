// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('@/lib/rateLimit', () => ({ createRateLimiter: () => async () => ({ success: true, resetTime: 0 }) }));
let cached: unknown;
vi.mock('next/cache', () => ({ unstable_cache: (fn: () => unknown) => async () => cached ?? fn() }));

const fetchMock = vi.fn();
const get = async (path: string, route: string) => {
  const { GET } = await import(/* @vite-ignore */ `./${route}/route`);
  return (await GET(new NextRequest(`http://localhost/api/${path}`))) as Response;
};

beforeEach(() => {
  cached = undefined;
  vi.resetModules();
  vi.stubGlobal('fetch', fetchMock.mockReset().mockRejectedValue(new Error('down')));
  for (const key of ['AIRKOREA_API_KEY', 'SEOUL_AIR_QUALITY_KEY', 'SEOUL_OPEN_DATA_KEY', 'WEATHER_API_KEY']) vi.stubEnv(key, 'k');
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it('dust-alert answers a failed lookup with an error that nobody caches, not with "no alert"', async () => {
  const res = await get('dust-alert', 'dust-alert');
  expect(res.status).toBe(503);
  expect(res.headers.get('Cache-Control')).toBe('no-store');
  expect(await res.json()).not.toHaveProperty('hasAlert');
});

it('air-quality caches a failed lookup only briefly', async () => {
  const res = await get('air-quality', 'air-quality');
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

const old = (hours: number) => ({ temperature: -3, humidity: 1, rainfall: 1, windSpeed: 1, sky: '비', fetchedAt: Date.now() - hours * 3600_000 });

it('weather keeps serving a cached value for a while, without internal fields', async () => {
  cached = old(1);
  const body = await (await get('weather?nx=60&ny=127', 'weather')).json();
  expect(body).toMatchObject({ temperature: -3 });
  expect(body).not.toHaveProperty('fetchedAt');
  expect(fetchMock).not.toHaveBeenCalled();
});

it('weather does not show hours-old values as current during an outage', async () => {
  cached = old(3);
  expect(await (await get('weather?nx=60&ny=127', 'weather')).json()).toMatchObject({ temperature: null });
});

it('weather waits before asking the KMA again after a failure', async () => {
  await get('weather?nx=60&ny=127', 'weather');
  const calls = fetchMock.mock.calls.length;
  await get('weather?nx=60&ny=127', 'weather');
  expect(fetchMock).toHaveBeenCalledTimes(calls);
});

it('weather asks the KMA again about a minute after a failure', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  await get('weather?nx=60&ny=127', 'weather');
  vi.setSystemTime(Date.now() + 61_000);
  fetchMock.mockResolvedValue(observed);
  const body = await (await get('weather?nx=60&ny=127', 'weather')).json();
  vi.useRealTimers();
  expect(body).toMatchObject({ temperature: -3 });
});

it('air-quality caches a missing reading only briefly', async () => {
  fetchMock.mockResolvedValue({ ok: true, text: async () => '<CODE>INFO-000</CODE><row><MSRSTN_NM>중구</MSRSTN_NM><MSRMT_YMD>202001010000</MSRMT_YMD></row>' });
  const res = await get(`air-quality?district=${encodeURIComponent('중구')}`, 'air-quality');
  expect(await res.json()).toMatchObject({ grade: '정보없음' });
  expect(res.headers.get('Cache-Control')).toContain('s-maxage=300,');
});

// 응답 없이 매달린 연결: 시간 제한 신호가 있어야만 끝난다.
const hang = (_url: string, init?: RequestInit) =>
  new Promise((_, reject) => init?.signal?.addEventListener('abort', () => reject(new Error('timeout'))));
const observed = { ok: true, json: async () => ({ response: { body: { items: { item: [{ category: 'T1H', obsrValue: '-3' }] } } } }) };
const quickTimeouts = () => vi.spyOn(AbortSignal, 'timeout').mockImplementation(() => {
  const controller = new AbortController();
  setTimeout(() => controller.abort(), 5);
  return controller.signal;
});

it('weather gives up when the KMA never answers', async () => {
  const timeout = quickTimeouts();
  fetchMock.mockImplementation(hang);
  expect(await (await get('weather?nx=60&ny=127', 'weather')).json()).toMatchObject({ temperature: null });
  timeout.mockRestore();
});

it('weather shows the temperature even when the sky lookup never answers', async () => {
  const timeout = quickTimeouts();
  fetchMock.mockImplementation((url: string, init?: RequestInit) => (url.includes('getUltraSrtFcst') ? hang(url, init) : Promise.resolve(observed)));
  expect(await (await get('weather?nx=60&ny=127', 'weather')).json()).toMatchObject({ temperature: -3, sky: null });
  timeout.mockRestore();
});

it('city-data answers with empty values when Seoul is down, so an open page drops its old ones', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  let res: Response | undefined;
  void get(`city-data?area=${encodeURIComponent('강남역')}&fields=weather,congestion`, 'city-data').then((r) => { res = r; });
  while (!res) {
    await vi.advanceTimersByTimeAsync(1_000); // 재시도 대기를 건너뛴다
    await new Promise((resolve) => setImmediate(resolve));
  }
  vi.useRealTimers();
  expect(res.status).toBe(200);
  expect(await res.json()).toMatchObject({ weather: null, congestion: null });
  expect(res.headers.get('Cache-Control')).toBe('public, s-maxage=60');
});

const observation = (values: Record<string, string>) => ({
  ok: true,
  json: async () => ({ response: { body: { items: { item: Object.entries(values).map(([category, obsrValue]) => ({ category, obsrValue })) } } } }),
});

it.each(['-999', '-998.9'])('weather treats a temperature marked missing (%s) as a failed lookup, so it is not cached', async (value) => {
  fetchMock.mockResolvedValue(observation({ T1H: value, REH: value, RN1: value, WSD: value }));
  expect(await (await get('weather?nx=60&ny=127', 'weather')).json()).toEqual({ temperature: null, humidity: null, rainfall: null, windSpeed: null, sky: null });
  const calls = fetchMock.mock.calls.length;
  await get('weather?nx=60&ny=127', 'weather');
  expect(fetchMock).toHaveBeenCalledTimes(calls); // 실패로 기록돼 바로 다시 묻지 않는다
});

it('weather leaves out only the items marked missing when the temperature is fine', async () => {
  fetchMock.mockResolvedValue(observation({ T1H: '-3.1', REH: '-998', RN1: '0', WSD: '-998.9' }));
  expect(await (await get('weather?nx=60&ny=127', 'weather')).json()).toMatchObject({ temperature: -3.1, humidity: null, rainfall: 0, windSpeed: null });
});
