import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { SeoulService } from '@/lib/seoulApi';

vi.mock('@/contexts/TennisDataContext', () => ({ useTennisData: () => ({ data: undefined, mutate: vi.fn() }) }));
vi.mock('@/contexts/ThemeContext', () => ({ useTheme: () => ({ isNeoBrutalism: false }) }));
vi.mock('@/lib/cn', () => ({ useThemeClass: () => (_: string, minimal: string) => minimal }));
vi.mock('@/lib/hooks/useKakaoLoaderWithHttps', () => ({ useKakaoLoaderWithHttps: () => [false, undefined] }));

import MapDiscoveryContent from './MapDiscoveryContent';

// react-kakao-maps-sdk는 실제 것을 쓰고, 그 아래 카카오 지도만 흉내 낸다.
class LatLng {
  constructor(public lat: number, public lng: number) {}
  equals(other: LatLng) { return this.lat === other.lat && this.lng === other.lng; }
}
class FakeMap {
  center: LatLng;
  level: number;
  constructor(public container: HTMLElement, options: { center: LatLng; level: number }) {
    this.center = options.center;
    this.level = options.level;
    created.push(this);
  }
  getCenter() { return this.center; }
  setCenter(center: LatLng) { this.center = center; }
  setLevel(level: number) { this.level = level; }
  addControl() {}
  removeControl() {}
  // 지도 높이 300px, 세로 1px = 위도 0.001도로 친다.
  getProjection() {
    return {
      containerPointFromCoords: (c: LatLng) => ({ x: 195, y: 150 + (this.center.lat - c.lat) * 1000 }),
      coordsFromContainerPoint: (p: { x: number; y: number }) => new LatLng(this.center.lat - (p.y - 150) / 1000, this.center.lng),
    };
  }
}
class FakeMarker { setMap() {} setPosition() {} setImage() {} }
class FakeOverlay {
  content = document.createElement('div');
  constructor() { document.createElement('div').append(this.content); }
  getContent() { return this.content; }
  setMap(map: FakeMap | null) { if (map) map.container.append(this.content.parentElement!); else this.content.parentElement!.remove(); }
  setPosition() {}
  setZIndex() {}
}

const addListener = vi.fn();
const created: FakeMap[] = [];
const currentMap = () => created.at(-1)!;
let finishLoading: (() => void) | undefined;
const view = () => ({ lat: currentMap().center.lat, lng: currentMap().center.lng, level: currentMap().level });
const SEOUL = { lat: 37.5665, lng: 126.978, level: 8 };
const gesture = () => { currentMap().setCenter(new LatLng(37.1, 127.9)); currentMap().setLevel(2); };
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

const court = (id: string, district: string, lat: string) => ({
  SVCID: id, SVCNM: id, SVCSTATNM: '접수중', AREANM: district, PLACENM: id, X: '127.0', Y: lat,
}) as SeoulService;
const page = <MapDiscoveryContent courts={[court('A', '강서구', '37.55'), court('B', '관악구', '37.47')]} updatedAt="2026-12-31T14:00:00.000Z" />;

beforeEach(() => {
  window.history.replaceState(null, '', '/');
  finishLoading = undefined;
  addListener.mockClear();
  vi.stubEnv('NEXT_PUBLIC_KAKAO_MAP_KEY', 'test');
  vi.stubGlobal('kakao', {
    maps: {
      load: (done: () => void) => done(),
      Map: FakeMap, LatLng, Coords: class {}, Marker: FakeMarker, ZoomControl: class {},
      MarkerImage: class {}, Size: class {}, Point: class { constructor(public x: number, public y: number) {} },
      CustomOverlay: FakeOverlay,
      ControlPosition: { RIGHT: 7 },
      event: { addListener, removeListener: vi.fn() },
    },
  });
});
// 지도가 사라질 때도 kakao를 쓰므로 먼저 화면을 내린다.
afterEach(() => { cleanup(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

it('손으로 옮기고 확대한 뒤에도 전체를 누르면 처음 화면으로 돌아간다', () => {
  render(page);
  expect(view()).toEqual(SEOUL);
  gesture();
  press('전체');
  expect(view()).toEqual(SEOUL);
});

it('배율이 같은 구로 바꾸거나 같은 구를 다시 눌러도 그 구가 보이게 맞춘다', () => {
  render(page);
  press('강서');
  expect(view()).toEqual({ lat: 37.55, lng: 127, level: 5 });
  gesture();
  press('관악');
  expect(view()).toEqual({ lat: 37.47, lng: 127, level: 5 });
  gesture();
  press('관악');
  expect(view()).toEqual({ lat: 37.47, lng: 127, level: 5 });
});

it('내 위치는 좌표가 같아도 누를 때마다 그곳으로 확대한다', () => {
  vi.stubGlobal('isSecureContext', true);
  const getCurrentPosition = (done: (pos: unknown) => void) => done({ coords: { latitude: 37.5, longitude: 127.1 } });
  vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { geolocation: { getCurrentPosition } }));
  render(page);
  for (let i = 0; i < 2; i++) {
    press('내 위치로 이동');
    expect(view()).toEqual({ lat: 37.5, lng: 127.1, level: 5 });
    gesture();
  }
});

it('지도가 준비되기 전에 누른 구도 준비되면 보여준다', () => {
  (window as unknown as { kakao: { maps: { load: unknown } } }).kakao.maps.load = (done: () => void) => { finishLoading = done; };
  render(page);
  press('강서');
  act(() => finishLoading!());
  expect(view()).toEqual({ lat: 37.55, lng: 127, level: 5 });
});

it('구 선택 줄이 지도와 겹치지 않아 확대 버튼을 가리지 않는다', () => {
  render(page);
  expect(screen.getByRole('button', { name: '전체' }).closest('.absolute')).toBeNull();
});

// 카카오 확대·축소 버튼은 지도 오른쪽 끝 35px 안에서 위 189px까지 차지한다(실제 화면에서 잰 값).
it('가로로 든 휴대폰처럼 지도가 낮아도 내 위치 버튼이 축소 버튼을 가리거나 축소 버튼이 잘리지 않는다', () => {
  render(page);
  const locate = screen.getByRole('button', { name: '내 위치로 이동' });
  const right = Number(/(?:^|\s)right-(\d+)(?:\s|$)/.exec(locate.className)?.[1]) * 4;
  expect(right).toBeGreaterThan(35);
  const filterBarHeight = 52;
  const root = locate.parentElement!.parentElement!;
  expect(parseInt(root.style.minHeight) - filterBarHeight).toBeGreaterThanOrEqual(189);
});

const tapMarker = (index: number) => {
  const taps = addListener.mock.calls.filter(([target, type]) => target instanceof FakeMarker && type === 'click');
  act(() => taps[index][2]());
};

it.each([
  ['높으면 안내 창 위쪽이 잘리지 않게 지도를 내려', 200, 37.55 + 0.088],
  ['낮으면 표시를 그대로 가운데에', 100, 37.55],
])('안내 창이 %s 보여준다', (_, popupHeight, lat) => {
  const height = vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(popupHeight);
  render(page);
  tapMarker(0);
  expect(screen.getByRole('button', { name: '닫기' })).toBeInTheDocument();
  expect(view().lat).toBeCloseTo(lat, 5);
  // 손으로 옮긴 뒤 같은 표시를 다시 눌러도 같은 자리에 맞춘다.
  gesture();
  tapMarker(0);
  expect(view().lat).toBeCloseTo(lat, 5);
  // 창이 닫히는 이동에는 높이를 더하지 않는다.
  press('강서');
  expect(view()).toEqual({ lat: 37.55, lng: 127, level: 5 });
  height.mockRestore();
});

it('안내 창이 열려 있는 동안에는 그 위를 덮는 요약을 숨긴다', () => {
  render(page);
  expect(screen.getByText(/예약가능 2개/)).toBeInTheDocument();
  tapMarker(0);
  expect(screen.queryByText(/예약가능 2개/)).toBeNull();
  press('닫기');
  expect(screen.getByText(/예약가능 2개/)).toBeInTheDocument();
});

it('창을 닫지 않고 다른 표시를 눌러도 이전 창을 다시 쓰지 않아 높이를 새로 잰다', () => {
  render(page);
  const overlay = () => screen.getByRole('button', { name: '닫기' }).closest('.flex-col')!.parentElement;
  tapMarker(0);
  const first = overlay();
  tapMarker(1);
  expect(overlay()).toHaveTextContent('관악구');
  expect(overlay()).not.toBe(first);
});

it('코트를 보고 뒤로 와도 고른 구가 그대로 보인다', () => {
  const first = render(page);
  press('강서');
  const chosen = view();
  first.unmount();
  render(page);
  expect(view()).toEqual(chosen);
  expect(screen.getByText(/전체 1개/)).toBeInTheDocument();
});
