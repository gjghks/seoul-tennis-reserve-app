import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

let kma: object | undefined;
let city: object;
vi.mock('swr', () => ({
  default: (key: string | null) => ({
    data: key?.startsWith('/api/weather') ? kma : key?.startsWith('/api/city-data') ? { area: '', weather: city } : undefined,
    isLoading: false,
  }),
}));
vi.mock('@/lib/cn', () => ({ useThemeClass: () => (neo: string) => neo, cn: (...c: unknown[]) => c.filter(Boolean).join(' ') }));
vi.mock('@/lib/hooks/useScrollFade', () => ({ useScrollFade: () => ({ scrollRef: { current: null }, showFade: false }) }));

import HomeWeatherCard from './HomeWeatherCard';
import WeatherInfoCard from './WeatherInfoCard';

const cards = {
  home: () => render(<HomeWeatherCard nx={60} ny={127} />),
  detail: () => render(<WeatherInfoCard nx={60} ny={127} isOutdoor isNeoBrutalism courtLat={37.5} courtLng={127} />),
};

const at = (hours: number) => {
  const t = new Date(Date.now() + (hours + 9) * 3600_000).toISOString();
  return { weatherTime: t.slice(0, 16).replace('T', ' '), time: t.replace(/\D/g, '').slice(0, 10) + '00' };
};

beforeEach(() => {
  kma = { temperature: -10, humidity: 40, rainfall: 0, windSpeed: 2, sky: '맑음' };
  city = { temp: -10, sensibleTemp: null, humidity: null, windSpeed: null, uvIndex: null, uvMsg: '', pcpMsg: '', sunrise: '', sunset: '', precipType: '', forecast24h: [], weatherTime: at(0).weatherTime };
});

it.each(['home', 'detail'] as const)('%s card hides the feels-like temperature when there is none', (card) => {
  const { container } = cards[card]();
  expect(container.textContent).toContain('습도 40%');
  expect(container.textContent).not.toContain('체감');
});

it.each(['home', 'detail'] as const)('%s card shows a real feels-like temperature, 0 included', (card) => {
  city = { ...city, sensibleTemp: -15 };
  const { container, unmount } = cards[card]();
  expect(container.textContent).toContain('체감 -15°C');
  unmount();
  city = { ...city, sensibleTemp: 0 };
  expect(cards[card]().container.textContent).toContain('체감 0°C');
});

it.each(['home', 'detail'] as const)('shows only the values that exist, with no stray separators, when the city data stands in for the KMA (%s)', (card) => {
  kma = { temperature: null, humidity: null, rainfall: null, windSpeed: null, sky: null };
  city = { ...city, sensibleTemp: -15 };
  const { container } = cards[card]();
  expect(container.textContent).toContain('-10°C');
  expect(container.textContent).not.toMatch(/·|null|습도|바람/);
});

it('home card uses the city data while the KMA has not answered', () => {
  kma = undefined;
  city = { ...city, humidity: 50, windSpeed: 1.7 };
  expect(cards.home().container.textContent).toMatch(/-10°C.*습도 50% · 바람 1.7m\/s/);
});

it('home card shows nothing when neither source has a temperature', () => {
  kma = undefined;
  city = { ...city, temp: null };
  expect(cards.home().container).toBeEmptyDOMElement();
});

it('marks a missing hourly temperature with a dash', () => {
  city = { ...city, forecast24h: [{ time: '202612311000', temp: null, rainChance: 0, sky: '맑음' }] };
  cards.detail();
  if (!screen.queryByText('–')) fireEvent.click(screen.getByRole('button'));
  expect(screen.getByText('–')).toBeInTheDocument();
});

it('shows snow and rain in the hourly forecast by type, not by amount', () => {
  city = { ...city, forecast24h: [
    { time: '202612311000', temp: -1, rainChance: 60, sky: '흐림', precipType: '눈', precipitation: '1.0' },
    { time: '202612311100', temp: 1, rainChance: 60, sky: '흐림', precipType: '비', precipitation: '1 미만' },
    { time: '202612311200', temp: 2, rainChance: 20, sky: '흐림', precipType: '없음', precipitation: '-' },
  ] };
  const { container } = cards.detail();
  if (!screen.queryByText('❄️')) fireEvent.click(screen.getByRole('button'));
  expect(container.textContent).toMatch(/10시❄️.*11시🌧️.*12시☁️/);
});

it('home card takes the sky from the city data when the KMA has none', () => {
  kma = { ...kma, sky: null };
  city = { ...city, precipType: '없음', forecast24h: [{ time: at(1).time, sky: '흐림' }] };
  expect(cards.home().container.textContent).toContain('흐림');
});

it('home card draws no sky icon when nobody knows the sky', () => {
  kma = { ...kma, sky: null };
  expect(cards.home().container.querySelector('svg')).toBeNull();
});

it('home card warns about snow without claiming 0mm of precipitation', () => {
  kma = { ...kma, sky: null };
  city = { ...city, precipType: '눈' };
  const text = cards.home().container.textContent;
  expect(text).toContain('눈이 와요');
  expect(text).not.toContain('0mm');
});

it('shows all 24 hours, so snow later in the day is visible', () => {
  city = { ...city, forecast24h: Array.from({ length: 24 }, (_, h) => (
    { time: `20270101${String(h).padStart(2, '0')}00`, temp: 0, rainChance: 0, sky: '흐림', precipType: h === 20 ? '눈' : '없음' }
  )) };
  const { container } = cards.detail();
  if (!screen.queryByText('00시')) fireEvent.click(screen.getByRole('button'));
  expect(container.textContent).toContain('20시❄️');
  expect(screen.getByText('23시')).toBeInTheDocument();
});

it.each([
  [11, '위험'],
  [7, '높음'],
  [3, '보통'],
  [0, '낮음'],
])('names, colours and warns by the UV index %s', (uvIndex, label) => {
  city = { ...city, uvIndex, uvMsg: '모자를 쓰세요. 그늘에 머무르세요.' };
  const { container, unmount } = cards.detail();
  const badge = screen.getByText(`자외선 ${label} (${uvIndex})`);
  expect(badge.className.includes('#a3e635')).toBe(uvIndex < 6);
  expect(container.textContent?.includes('모자를 쓰세요')).toBe(uvIndex >= 3);
  unmount();
  expect(cards.home().container.textContent?.includes(`자외선 ${label} (${uvIndex})`)).toBe(uvIndex >= 3);
});

it('shows no UV line when there is no UV value', () => {
  expect(cards.detail().container.textContent).not.toContain('자외선');
});

it.each(['home', 'detail'] as const)('%s card does not deny snow that its own forecast shows', (card) => {
  city = { ...city, sunrise: '07:47', sunset: '17:24', pcpMsg: '비 또는 눈 소식이 없어요.', forecast24h: [{ time: at(3).time, temp: -1, rainChance: 60, sky: '흐림', precipType: '눈' }] };
  const { container } = cards[card]();
  expect(container.textContent).toMatch(/\d시부터 눈 예보 \(60%\)/);
  expect(container.textContent).not.toContain('소식이 없어요');
});
