// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { getDustGrade, resolveAirWarning, resolveDustAlert } from './airQualityApi';

const official = (highestLevel: '경보' | '주의보', highestItemCode: 'PM10' | 'PM25') =>
  ({ hasAlert: true, alerts: [], highestLevel, highestItemCode, highestValue: 1, updatedAt: '' });
const none = { hasAlert: false, alerts: [], highestLevel: null, highestItemCode: null, highestValue: null, updatedAt: '' };

it('shows the issued level and pollutant, not the ones the readings suggest', () => {
  expect(resolveDustAlert(official('주의보', 'PM10'), { pm10: 320, pm25: 160 })).toEqual({ level: '주의보', status: '주의보 발령 중', label: '미세먼지 주의보 발령 중' });
  expect(resolveDustAlert(official('경보', 'PM25'), { pm10: 20, pm25: 80 })?.label).toBe('초미세먼지 경보 발령 중');
  expect(resolveDustAlert(official('경보', 'PM10'), undefined)?.label).toBe('미세먼지 경보 발령 중');
});

it('only calls high readings 급 when nothing was issued', () => {
  for (const alert of [none, undefined]) {
    expect(resolveDustAlert(alert, { pm10: 320, pm25: 10 })?.label).toBe('미세먼지 경보급');
    expect(resolveDustAlert(alert, { pm10: 20, pm25: 80 })?.label).toBe('초미세먼지 주의보급');
    expect(resolveDustAlert(alert, { pm10: 20, pm25: 10 })).toBeNull();
  }
});

const HOUR = 3600_000;
const start = new Date('2027-01-01T01:10:00Z').getTime(); // 10:10 KST
const row = (district: string, measured: string) =>
  `<row><MSRSTN_NM>${district}</MSRSTN_NM><CAI_GRD>좋음</CAI_GRD><CAI>40</CAI><PM>20</PM><FPM>10</FPM><MSRMT_YMD>${measured}</MSRMT_YMD></row>`;
const answer = (...rows: string[]) => vi.fn(async () => ({ ok: true, text: async () => `<CODE>INFO-000</CODE>${rows.join('')}` }));

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv('SEOUL_AIR_QUALITY_KEY', 'k');
  vi.useFakeTimers({ now: start, toFake: ['Date'] });
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it('keeps the last reading for a while during an outage, then stops showing it', async () => {
  vi.stubGlobal('fetch', answer(row('중구', '202701011000')));
  const { getAirQualityByDistrict, getSeoulAverageAirQuality } = await import('./airQualityApi');
  expect((await getAirQualityByDistrict('중구'))?.grade).toBe('좋음');
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('down')));
  vi.setSystemTime(start + 2 * HOUR);
  expect((await getAirQualityByDistrict('중구'))?.grade).toBe('좋음');
  vi.setSystemTime(start + 3 * HOUR);
  expect(await getAirQualityByDistrict('중구').catch(() => null)).toBeNull();
  expect(await getSeoulAverageAirQuality().catch(() => null)).toBeNull();
});

it('leaves out a station whose reading stopped updating, even while the API answers', async () => {
  vi.stubGlobal('fetch', answer(row('중구', '202701011000'), row('용산구', '202612312300').replace('>40<', '>400<')));
  const { getAirQualityByDistrict, getSeoulAverageAirQuality } = await import('./airQualityApi');
  expect(await getAirQualityByDistrict('용산구')).toBeNull();
  expect(await getSeoulAverageAirQuality()).toMatchObject({ grade: '좋음', cai: 40, measuredAt: '202701011000' });
});

it('uses a reading whose time cannot be read, judging it by when it was fetched', async () => {
  vi.stubGlobal('fetch', answer(row('중구', '')));
  const { getAirQualityByDistrict } = await import('./airQualityApi');
  expect((await getAirQualityByDistrict('중구'))?.grade).toBe('좋음');
});

it.each([
  [30, 15, '좋음'], [31, 15, '보통'], [30, 16, '보통'], [80, 35, '보통'], [81, 10, '나쁨'], [10, 36, '나쁨'],
  [150, 75, '나쁨'], [151, 10, '매우나쁨'], [10, 76, '매우나쁨'], [null, 20, '보통'], [90, null, '나쁨'], [null, null, '정보없음'],
])('grades the dust by the worse of PM10 %s and PM2.5 %s: %s', (pm10, pm25, grade) => {
  expect(getDustGrade({ pm10, pm25 })).toBe(grade);
});

it('blames the dust only when the dust is bad', () => {
  expect(resolveAirWarning({ grade: '나쁨', pm10: 28, pm25: 14 })).toMatchObject({ label: '대기질', grade: '나쁨' });
  expect(resolveAirWarning({ grade: '매우나쁨', pm10: null, pm25: null })).toMatchObject({ label: '대기질', grade: '매우나쁨' });
  expect(resolveAirWarning({ grade: '나쁨', pm10: 28, pm25: 40 })).toMatchObject({ label: '미세먼지', grade: '나쁨' });
  expect(resolveAirWarning({ grade: '보통', pm10: 28, pm25: 14 })).toBeNull();
  expect(resolveAirWarning(undefined)).toBeNull();
});

it('does not name a deciding pollutant for the Seoul average', async () => {
  vi.stubGlobal('fetch', answer(row('중구', '202701011000')));
  const { getSeoulAverageAirQuality } = await import('./airQualityApi');
  expect((await getSeoulAverageAirQuality())?.mainPollutant).toBe('');
});
