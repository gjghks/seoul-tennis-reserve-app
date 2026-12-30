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
