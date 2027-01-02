import { expect, it } from 'vitest';
import { forecastIcon, resolveCurrentSky, resolveRainOutlook } from './sky';

it.each([
  ['흐림', '눈', '❄️'], ['흐림', '비/눈', '❄️'], ['흐림', '눈날림', '❄️'],
  ['흐림', '비', '🌧️'], ['구름많음', '소나기', '🌧️'], ['흐림', '빗방울', '🌧️'],
  ['맑음', '없음', '☀️'], ['구름많음', '-', '⛅'], ['흐림', undefined, '☁️'],
  [null, '없음', '–'], ['', undefined, '–'],
])('%s + %s → %s', (sky, precipType, icon) => {
  expect(forecastIcon(sky, precipType)).toBe(icon);
});

const now = new Date('2026-12-31T00:50:00+09:00');
const city = {
  weatherTime: '2026-12-31 00:40',
  precipType: '없음',
  forecast24h: [{ time: '202612302300', sky: '맑음' }, { time: '202612310100', sky: '흐림' }],
};

it('uses the KMA sky first, then current precipitation, then the next forecast hour', () => {
  expect(resolveCurrentSky('구름많음', 0, { ...city, precipType: '눈' }, now)).toBe('구름많음');
  expect(resolveCurrentSky(null, 0, { ...city, precipType: '눈' }, now)).toBe('눈');
  expect(resolveCurrentSky(null, 0, city, now)).toBe('흐림');
});

it('does not guess from old, missing or contradicting data', () => {
  expect(resolveCurrentSky(null, 0, { ...city, precipType: '눈', weatherTime: '2026-12-30 22:00' }, now)).toBeNull();
  expect(resolveCurrentSky(null, 0.5, city, now)).toBeNull();
  expect(resolveCurrentSky(null, 0, { ...city, forecast24h: [] }, now)).toBeNull();
  expect(resolveCurrentSky(null, 0, { ...city, weatherTime: '' }, now)).toBeNull();
  expect(resolveCurrentSky(null, 0, null, now)).toBeNull();
});

const dryMsg = '비 또는 눈 소식이 없어요.';
const hour = (time: string, precipType: string, rainChance = 60) => ({ time, precipType, rainChance });

it.each([
  ['dry now, snow later', [hour('202612310000', '없음', 0), hour('202612311700', '눈'), hour('202612311800', '눈')], '17시부터 눈 예보 (60%)'],
  ['first wet hour after midnight', [hour('202612312300', '없음', 0), hour('202701010000', '비/눈', 70)], '내일 0시부터 비/눈 예보 (70%)'],
  ['this hour counts', [hour('202612310000', '비')], '0시부터 비 예보 (60%)'],
  ['a wet hour that has passed', [hour('202612302300', '비'), hour('202612310100', '없음', 0)], dryMsg],
  ['no chance given', [hour('202612310900', '비', 0)], '9시부터 비 예보'],
  ['no forecast', undefined, dryMsg],
])('rain outlook: %s', (_name, forecast, expected) => {
  expect(resolveRainOutlook(dryMsg, forecast, now)).toBe(expected);
});
