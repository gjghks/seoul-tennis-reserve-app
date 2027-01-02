import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

const clear = { temperature: 10, humidity: 40, rainfall: 0, windSpeed: 2, sky: '맑음' };
const item = (itemCode: string, issueGbn: string, issueVal: number) =>
  ({ sn: issueVal, itemCode, issueGbn, issueVal, issueDate: '2027-03-01', issueTime: '10:00', districtName: '서울', moveName: '서울권역', clearDate: null, clearTime: null });
let kma: object | undefined;
let air: object | undefined;
let alert: object | undefined;
vi.mock('swr', () => ({
  default: (key: string | null) => ({
    data: key?.startsWith('/api/weather') ? kma : key?.startsWith('/api/air-quality') ? air : key === '/api/dust-alert' ? alert : undefined,
    isLoading: false,
  }),
}));
vi.mock('@/lib/cn', () => ({ useThemeClass: () => (neo: string) => neo, cn: (...c: unknown[]) => c.filter(Boolean).join(' ') }));
vi.mock('@/lib/hooks/useScrollFade', () => ({ useScrollFade: () => ({ scrollRef: { current: null }, showFade: false }) }));

import DustAlertBanner from './DustAlertBanner';
import HomeWeatherCard from './HomeWeatherCard';
import WeatherBadge from './WeatherBadge';
import WeatherInfoCard from './WeatherInfoCard';

const cards = [
  ['home card', () => <HomeWeatherCard nx={60} ny={127} />],
  ['detail card', () => <WeatherInfoCard nx={60} ny={127} isOutdoor isNeoBrutalism district="중구" />],
  ['badge', () => <WeatherBadge nx={60} ny={127} district="중구" />],
  ['compact badge', () => <WeatherBadge nx={60} ny={127} district="중구" compact />],
] as const;

beforeEach(() => {
  kma = clear;
  // 측정값은 경보 수준이지만 공식 발령은 주의보
  air = { grade: '매우나쁨', cai: 300, pm10: 320, pm25: 20 };
  alert = { hasAlert: true, highestLevel: '주의보', highestItemCode: 'PM10', highestValue: 160, alerts: [item('PM10', '주의보', 160)] };
});

it.each(cards)('%s names the level that was really issued', (_name, card) => {
  const { container } = render(card());
  expect(container).toHaveTextContent('주의보 발령 중');
  expect(container).not.toHaveTextContent(/(^|[^의]) ?경보/);
});

it.each(cards)('%s still shows an issued alert when the readings are missing', (_name, card) => {
  air = undefined;
  expect(render(card()).container).toHaveTextContent('주의보 발령 중');
});

it.each(cards)('%s says 급 when nothing was issued', (_name, card) => {
  alert = { hasAlert: false, highestLevel: null, highestItemCode: null, highestValue: null, alerts: [] };
  const { container } = render(card());
  expect(container).toHaveTextContent('경보급');
  expect(container).not.toHaveTextContent('발령 중');
});

it.each([['indoor', false, '맑음'], ['outdoor in the rain', true, '비']])('detail card keeps the alert without readings: %s', (_name, isOutdoor, sky) => {
  air = { grade: '정보없음', cai: null, pm10: null, pm25: null };
  kma = { ...kma, sky };
  render(<WeatherInfoCard nx={60} ny={127} isOutdoor={isOutdoor} isNeoBrutalism district="중구" />);
  expect(screen.getByText('미세먼지 주의보 발령 중')).toBeInTheDocument();
});

it('compact badge names the pollutant and does not put a PM2.5 number next to a PM10 alert', () => {
  const { container } = render(<WeatherBadge nx={60} ny={127} district="중구" compact />);
  expect(container).toHaveTextContent('매우나쁨미세먼지 주의보 발령 중');
});

it('banner details describe the alert named in the banner', () => {
  alert = { hasAlert: true, highestLevel: '경보', highestItemCode: 'PM10', highestValue: 400, alerts: [item('PM25', '주의보', 80), item('PM10', '경보', 400)] };
  render(<DustAlertBanner />);
  fireEvent.click(screen.getByRole('button', { expanded: false }));
  expect(screen.getByText(/농도:/)).toHaveTextContent('경보 (농도: 400');
});

it.each([
  ['an empty answer', { temperature: null, humidity: null, rainfall: null, windSpeed: null, sky: null }],
  ['no answer', undefined],
])('badges keep the air grade and the alert without a temperature: %s', (_name, weather) => {
  kma = weather;
  const compact = render(<WeatherBadge nx={60} ny={127} district="중구" compact />).container;
  expect(compact).toHaveTextContent('🚫매우나쁨미세먼지 주의보 발령 중');
  expect(compact).not.toHaveTextContent(/°C|·/);
  const full = render(<WeatherBadge nx={60} ny={127} district="중구" />).container;
  expect(full).toHaveTextContent('미세먼지 주의보 발령 중');
  expect(full).not.toHaveTextContent('°C');
});

it('badge is hidden when nothing is known', () => {
  kma = air = alert = undefined;
  expect(render(<WeatherBadge nx={60} ny={127} district="중구" compact />).container).toBeEmptyDOMElement();
});

it('색이 있는 배지 안의 PM2.5 숫자는 배지의 검은 글자색을 그대로 쓴다', () => {
  alert = undefined;
  air = { grade: '나쁨', cai: 120, pm10: 60, pm25: 50 };
  render(<WeatherBadge nx={60} ny={127} district="중구" />);
  expect(screen.getByText(/PM2.5 50/).className).not.toContain('text-');
});

it.each(cards)('%s does not blame the dust when something else makes the air bad', (name, card) => {
  alert = undefined;
  air = { grade: '나쁨', cai: 120, pm10: 28, pm25: 14, mainPollutant: 'O3' };
  const { container } = render(card());
  expect(container).toHaveTextContent(name.includes('badge') ? '대기질 나쁨' : '대기질이 나빠요. 실내 코트를 추천합니다');
  expect(container).not.toHaveTextContent(/미세먼지 ?(나쁨|주의)/);
  if (!name.includes('badge')) expect(container).toHaveTextContent('미세먼지좋음');
});

it.each(cards)('%s warns about the dust when the dust is bad', (name, card) => {
  alert = undefined;
  air = { grade: '보통', cai: 90, pm10: 60, pm25: 50, mainPollutant: 'PM-2.5' };
  const { container } = render(card());
  expect(container).toHaveTextContent('나쁨');
  expect(container).not.toHaveTextContent('대기질');
  if (!name.includes('badge')) expect(container).toHaveTextContent('미세먼지 주의! 실내 코트를 추천합니다');
});

it('compact badge grades the dust, not the overall index', () => {
  alert = undefined;
  air = { grade: '보통', cai: 51, pm10: 18, pm25: 13, mainPollutant: 'O3' };
  expect(render(<WeatherBadge nx={60} ny={127} district="중구" compact />).container).toHaveTextContent('좋음13');
});
