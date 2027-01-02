import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useEffect } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { SeoulService } from '@/lib/seoulApi';

const loader = vi.hoisted(() => ({ error: undefined as Error | undefined }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/contexts/ThemeContext', () => ({ useTheme: () => ({ isNeoBrutalism: false }) }));
vi.mock('@/lib/cn', () => ({ useThemeClass: () => (_: string, minimal: string) => minimal }));
vi.mock('@/lib/hooks/useKakaoLoaderWithHttps', () => ({ useKakaoLoaderWithHttps: () => [false, loader.error] }));
const map = vi.hoisted(() => ({ center: '', setCenter(c: { lat: number; lng: number }) { this.center = `${c.lat},${c.lng}`; } }));
// 카카오처럼 창 하나마다 요소 하나를 만든다. 요소가 바뀌어야 카카오가 높이를 다시 잰다.
// 지도는 실제처럼 center 값이 달라질 때만 옮긴다.
vi.mock('react-kakao-maps-sdk', () => ({
  Map: function FakeMap({ children, center: { lat, lng }, onCreate }: {
    children: React.ReactNode; center: { lat: number; lng: number }; onCreate?: (m: typeof map) => void;
  }) {
    useEffect(() => { onCreate?.(map); }, [onCreate]);
    useEffect(() => { map.setCenter({ lat, lng }); }, [lat, lng]);
    return <div>{children}</div>;
  },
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
const page = (courts: SeoulService[], focus: { placeName: string }) => (
  <KakaoMapView courts={courts} district="jung-gu" focus={focus} />
);
const A = { placeName: 'A' };
const settle = () => act(() => { vi.runAllTimers(); });

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('kakao', { maps: { LatLng: class { constructor(public lat: number, public lng: number) {} } } });
  vi.stubEnv('NEXT_PUBLIC_KAKAO_MAP_KEY', 'test');
});
afterEach(() => { cleanup(); loader.error = undefined; vi.useRealTimers(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

it('지도를 불러오지 못하면 지도 높이를 그대로 두고 알린다', () => {
  loader.error = new Error('x');
  render(<KakaoMapView courts={[a1]} district="jung-gu" />);
  expect(screen.getByText('지도를 불러올 수 없습니다.').closest('.h-\\[400px\\]')).not.toBeNull();
});

it.each([
  ['다른 시설로 바뀌면', [a1, a2, b1], { placeName: 'B' }],
  ['같은 시설의 코트 수가 바뀌면', [a1, b1], A],
])('%s 안내 창을 새로 만들어 높이를 다시 잰다', (_, courts, focus) => {
  const { rerender } = render(page([a1, a2, b1], A));
  settle();
  const first = screen.getByTestId('overlay');
  rerender(page(courts, focus));
  settle();
  expect(screen.getByTestId('overlay')).not.toBe(first);
});

it('코트가 몇 개든 목록 높이를 제한해 안내 창이 지도보다 커지지 않는다', () => {
  render(page([a1, a2], A));
  settle();
  const list = screen.getByRole('button', { name: /a1/ }).parentElement!;
  expect(list).toHaveStyle({ maxHeight: '300px', overflowY: 'auto' });
});

it('닫은 안내 창은 시설 이름을 다시 누르면 열리고, 목록이 새로 와도 저절로 열리지 않는다', () => {
  const { rerender } = render(page([a1, b1], A));
  settle();
  fireEvent.click(screen.getByRole('button', { name: '✕' }));
  rerender(page([a1, a2, b1], A));
  settle();
  expect(screen.queryByTestId('overlay')).toBeNull();
  rerender(page([a1, a2, b1], { placeName: 'A' }));
  settle();
  expect(screen.getByTestId('overlay')).toHaveTextContent('A');
});

it('지도를 손으로 옮긴 뒤 같은 시설을 다시 눌러도 그 시설로 지도를 옮기고, 목록만 새로 오면 그대로 둔다', () => {
  const { rerender } = render(page([a1, b1], A));
  settle();
  expect(map.center).toBe('37.5,127');
  map.center = '손으로 옮김';
  rerender(page([a1, a2, b1], A));
  settle();
  expect(map.center).toBe('손으로 옮김');
  rerender(page([a1, a2, b1], { placeName: 'A' }));
  settle();
  expect(map.center).toBe('37.5,127');
});

it('지도에 아직 없던 시설은 목록이 온 뒤에 연다', () => {
  const { rerender } = render(page([b1], A));
  settle();
  expect(screen.queryByTestId('overlay')).toBeNull();
  rerender(page([a1, b1], A));
  settle();
  expect(screen.getByTestId('overlay')).toHaveTextContent('A');
});
