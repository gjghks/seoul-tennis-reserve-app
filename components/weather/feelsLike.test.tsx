import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

let kma: object;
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

beforeEach(() => {
  kma = { temperature: -10, humidity: 40, rainfall: 0, windSpeed: 2, sky: '맑음' };
  city = { temp: -10, sensibleTemp: null, humidity: null, windSpeed: null, uvIndex: '', uvIndexLevel: '', uvMsg: '', pcpMsg: '', sunrise: '', sunset: '', precipType: '', forecast24h: [] };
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

it('shows only the values that exist, with no stray separators, when the city data stands in for the KMA', () => {
  kma = { temperature: null, humidity: null, rainfall: null, windSpeed: null, sky: null };
  city = { ...city, sensibleTemp: -15 };
  const { container } = cards.detail();
  expect(container.textContent).toContain('-10°C');
  expect(container.textContent).not.toMatch(/·|null|습도|바람/);
});

it('marks a missing hourly temperature with a dash', () => {
  city = { ...city, forecast24h: [{ time: '202612311000', temp: null, rainChance: 0, sky: '맑음', precipitation: '' }] };
  cards.detail();
  if (!screen.queryByText('–')) fireEvent.click(screen.getByRole('button'));
  expect(screen.getByText('–')).toBeInTheDocument();
});
