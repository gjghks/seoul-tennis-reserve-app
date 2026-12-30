import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Api = typeof import('./livingWeatherApi');
const fetchMock = vi.fn();
let api: Api;

// Values captured from the live V5 API (은평구, 2026-12-30 18:00 announcement).
const UV = { code: 'A07_2', areaNo: '1138000000', date: '2026123018', h0: '0', h3: '0', h6: '0', h9: '0', h12: '0', h15: '1', h18: '1', h21: '0', h24: '0', h27: '0', h30: '0', h33: '0', h36: '0', h39: '1', h42: '2', h45: '1', h48: '0', h51: '0', h54: '0', h57: '0', h60: '0', h63: '3', h66: '1', h69: '1', h72: '1', h75: '0' };
const AIR = { code: 'A09', areaNo: '1138000000', date: '2026123018', h3: '100', h6: '100', h9: '100', h12: '100', h15: '100', h18: '75', h21: '50', h24: '50' };

const answer = (item: object) => ({ ok: true, json: async () => ({ response: { header: { resultCode: '00', resultMsg: 'NORMAL_SERVICE' }, body: { items: { item: [item] } } } }) });
const serve = (uv: object = UV, air: object = AIR) =>
  fetchMock.mockImplementation(async (url: string) => answer(url.includes('getUVIdx') ? uv : air));
const at = (iso: string) => vi.setSystemTime(new Date(iso));

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.stubEnv('LIVING_WEATHER_API_KEY', 'k');
  vi.stubGlobal('fetch', fetchMock);
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  fetchMock.mockReset();
  vi.resetModules();
  api = await import('./livingWeatherApi');
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('getLivingWeatherData', () => {
  it('asks the V5 service for the current KST hour', async () => {
    at('2026-12-30T17:10:00Z'); // 02:10 KST on the 31st
    serve();
    await api.getLivingWeatherData('은평구');
    const urls = fetchMock.mock.calls.map(([url]) => new URL(url));
    expect(urls.map((u) => u.pathname)).toEqual([
      '/1360000/LivingWthrIdxServiceV5/getUVIdxV5',
      '/1360000/LivingWthrIdxServiceV5/getAirDiffusionIdxV5',
    ]);
    expect(urls[0].searchParams.get('time')).toBe('2026123102');
  });

  it('groups UV by KST calendar day, not by hours since the announcement', async () => {
    at('2026-12-30T13:00:00Z'); // 22:00 KST on the 30th
    serve();
    const { uv } = await api.getLivingWeatherData('은평구');
    expect(uv).toMatchObject({ todayMax: 0, tomorrowMax: 1, dayAfterMax: 2 });
  });

  it('moves the days on after midnight', async () => {
    at('2026-12-30T13:00:00Z');
    serve();
    await api.getLivingWeatherData('은평구');
    at('2026-12-30T15:30:00Z'); // 00:30 KST, still inside the 3-hour cache
    const { uv } = await api.getLivingWeatherData('은평구');
    expect(uv).toMatchObject({ todayMax: 1, tomorrowMax: 2, dayAfterMax: 3 });
  });

  it('reports the air stagnation of the slot nearest to now', async () => {
    serve();
    at('2026-12-30T09:10:00Z'); // 18:10 KST, first slot is 21:00
    expect((await api.getLivingWeatherData('은평구')).airDiffusion?.currentLevel).toBe(100);
    at('2026-12-31T03:20:00Z'); // 12:20 KST next day = h18
    const { airDiffusion } = await api.getLivingWeatherData('은평구');
    expect(airDiffusion).toMatchObject({ currentLevel: 75, currentLabel: '높음' });
  });

  it('does not keep an empty answer, so the next request tries again', async () => {
    at('2026-12-30T13:00:00Z');
    fetchMock.mockResolvedValue({ ok: false, status: 400 });
    expect(await api.getLivingWeatherData('은평구')).toMatchObject({ uv: null, airDiffusion: null });
    serve();
    expect((await api.getLivingWeatherData('은평구')).uv).not.toBeNull();
  });

  it('keeps one index when the other one fails', async () => {
    at('2026-12-30T13:00:00Z');
    fetchMock.mockImplementation(async (url: string) => (url.includes('getUVIdx') ? { ok: false, status: 500 } : answer(AIR)));
    const data = await api.getLivingWeatherData('은평구');
    expect(data.uv).toBeNull();
    expect(data.airDiffusion?.currentLevel).toBe(100);
  });
});
