import { afterEach, expect, it, vi } from 'vitest';
import { extractCongestion, extractParking, extractWeather, type CityData } from './seoulCityDataApi';

const extract = (weather: object) => extractWeather({ WEATHER_STTS: [weather] } as unknown as CityData);

it('keeps missing measurements empty instead of turning them into 0', () => {
  expect(extract({ TEMP: '-10.2', SENSIBLE_TEMP: null, HUMIDITY: '', WIND_SPD: '점검중', FCST24HOURS: [{ TEMP: '' }] })).toMatchObject({
    temp: -10.2, sensibleTemp: null, humidity: null, windSpeed: null, forecast24h: [{ temp: null }],
  });
});

it('keeps a real 0', () => {
  expect(extract({ TEMP: '0', SENSIBLE_TEMP: '0.0', HUMIDITY: '40', WIND_SPD: '0' })).toMatchObject({
    temp: 0, sensibleTemp: 0, humidity: 40, windSpeed: 0,
  });
});

it('passes on the hourly precipitation type as well as the amount', () => {
  const forecast = [{ TEMP: '-1', SKY_STTS: '흐림', PRECPT_TYPE: '눈', PRECIPITATION: '1.0' }];
  expect(extract({ FCST24HOURS: forecast })?.forecast24h[0]).toMatchObject({ sky: '흐림', precipType: '눈', precipitation: '1.0' });
});

// 서울시가 2026년 7~8월 사이에 두 값의 자리를 예고 없이 바꿨다.
it.each([
  ['now', { UV_INDEX: '3', UV_INDEX_LVL: '보통' }, 3],
  ['before 2026-08', { UV_INDEX: '보통', UV_INDEX_LVL: '3' }, 3],
  ['at night', { UV_INDEX: '0', UV_INDEX_LVL: '낮음' }, 0],
  ['missing', { UV_INDEX: '', UV_INDEX_LVL: '' }, null],
  ['under maintenance', { UV_INDEX: '점검중', UV_INDEX_LVL: '점검중' }, null],
])('finds the UV index whichever field holds it: %s', (_, uv, expected) => {
  expect(extract(uv)?.uvIndex).toBe(expected);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it('does not pass on weather observed more than two hours ago', () => {
  vi.useFakeTimers({ now: new Date('2027-01-01T03:00:00Z'), toFake: ['Date'] }); // 12:00 KST
  expect(extract({ TEMP: '1', WEATHER_TIME: '2027-01-01 10:00' })?.temp).toBe(1);
  expect(extract({ TEMP: '1', WEATHER_TIME: '2027-01-01 09:50' })).toBeNull();
});

it('serves saved city data for two hours of an outage, not longer', async () => {
  vi.resetModules();
  vi.stubEnv('SEOUL_OPEN_DATA_KEY', 'k');
  const start = new Date('2027-01-01T03:00:00Z').getTime();
  vi.useFakeTimers({ now: start, toFake: ['Date', 'setTimeout', 'clearTimeout'] });
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, text: async () => JSON.stringify({ CITYDATA: { AREA_NM: '강남역', AREA_CD: 'P' } }) })));
  const { fetchCityData } = await import('./seoulCityDataApi');
  await fetchCityData('강남역');
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('down')));
  const later = async (ms: number) => {
    vi.setSystemTime(start + ms);
    const result = fetchCityData('강남역').then((d) => d?.AREA_NM, (e: Error) => e.message);
    await vi.runAllTimersAsync();
    return result;
  };
  expect(await later(3600_000)).toBe('강남역');
  expect(await later(2 * 3600_000 + 1)).toBe('down');
});

it('does not pass on a crowd level counted more than two hours ago', () => {
  vi.useFakeTimers({ now: new Date('2027-01-01T03:00:00Z'), toFake: ['Date'] }); // 12:00 KST
  const at = (PPLTN_TIME: string) => extractCongestion({ LIVE_PPLTN_STTS: [{ AREA_CONGEST_LVL: '붐빔', PPLTN_TIME }] } as unknown as CityData);
  expect(at('2027-01-01 10:00')?.level).toBe('붐빔');
  expect(at('2027-01-01 09:55')).toBeNull();
});

it('lists a car park once when the feed repeats it without its time unit', () => {
  const lot = (PRK_NM: string, TIME_RATES: string, ADDRESS: string) => ({
    PRK_NM, PRK_TYPE: 'BP', CPCTY: '50', PAY_YN: 'Y', RATES: '1000', TIME_RATES, ADD_RATES: '200', ADD_TIME_RATES: '10', ADDRESS, LAT: '37.53', LNG: '127.07',
  });
  const rows = [lot('뚝섬1주차장', '0', '자양동 1'), lot('뚝섬2주차장', '30', '자양동 2'), lot('뚝섬1주차장', '30', '강변북로 1'), lot('뚝섬2주차장', '0', '강변북로 2')];
  const parking = extractParking({ PRK_STTS: rows } as unknown as CityData);
  expect(parking.map((p) => [p.name, p.rates, p.timeRates])).toEqual([['뚝섬1주차장', 1000, 30], ['뚝섬2주차장', 1000, 30]]);
});
