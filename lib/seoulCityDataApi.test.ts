import { expect, it } from 'vitest';
import { extractWeather, type CityData } from './seoulCityDataApi';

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
