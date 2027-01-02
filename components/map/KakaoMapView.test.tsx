import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { SeoulService } from '@/lib/seoulApi';

const loader = vi.hoisted(() => ({ error: undefined as Error | undefined }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/contexts/ThemeContext', () => ({ useTheme: () => ({ isNeoBrutalism: false }) }));
vi.mock('@/lib/cn', () => ({ useThemeClass: () => (_: string, minimal: string) => minimal }));
vi.mock('@/lib/hooks/useKakaoLoaderWithHttps', () => ({ useKakaoLoaderWithHttps: () => [false, loader.error] }));
// 카카오처럼 창 하나마다 요소 하나를 만든다. 요소가 바뀌어야 카카오가 높이를 다시 잰다.
vi.mock('react-kakao-maps-sdk', () => ({
  Map: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  MapMarker: () => null,
  ZoomControl: () => null,
  CustomOverlayMap: ({ children }: { children: React.ReactNode }) => <div data-testid="overlay">{children}</div>,
}));

import KakaoMapView from './KakaoMapView';

const court = (id: string, place: string, lat: string) => ({
  SVCID: id, SVCNM: id, SVCSTATNM: '접수중', PLACENM: place, X: '127.0', Y: lat,
}) as SeoulService;
const a1 = court('a1', 'A', '37.5');
const a2 = court('a2', 'A', '37.5');
const b1 = court('b1', 'B', '37.6');
const page = (courts: SeoulService[], focus: string) => (
  <KakaoMapView courts={courts} district="jung-gu" focusPlaceName={focus} />
);
const settle = () => act(() => { vi.runAllTimers(); });

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv('NEXT_PUBLIC_KAKAO_MAP_KEY', 'test');
});
afterEach(() => { cleanup(); loader.error = undefined; vi.useRealTimers(); vi.unstubAllEnvs(); });

it('지도를 불러오지 못하면 지도 높이를 그대로 두고 알린다', () => {
  loader.error = new Error('x');
  render(<KakaoMapView courts={[a1]} district="jung-gu" />);
  expect(screen.getByText('지도를 불러올 수 없습니다.').closest('.h-\\[400px\\]')).not.toBeNull();
});

it.each([
  ['다른 시설로 바뀌면', [a1, a2, b1], 'B'],
  ['같은 시설의 코트 수가 바뀌면', [a1, b1], 'A'],
])('%s 안내 창을 새로 만들어 높이를 다시 잰다', (_, courts, focus) => {
  const { rerender } = render(page([a1, a2, b1], 'A'));
  settle();
  const first = screen.getByTestId('overlay');
  rerender(page(courts, focus));
  settle();
  expect(screen.getByTestId('overlay')).not.toBe(first);
});

it('코트가 몇 개든 목록 높이를 제한해 안내 창이 지도보다 커지지 않는다', () => {
  render(page([a1, a2], 'A'));
  settle();
  const list = screen.getByRole('button', { name: /a1/ }).parentElement!;
  expect(list).toHaveStyle({ maxHeight: '300px', overflowY: 'auto' });
});
