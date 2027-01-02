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
}
class FakeMarker { setMap() {} setPosition() {} setImage() {} }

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
  finishLoading = undefined;
  vi.stubEnv('NEXT_PUBLIC_KAKAO_MAP_KEY', 'test');
  vi.stubGlobal('kakao', {
    maps: {
      load: (done: () => void) => done(),
      Map: FakeMap, LatLng, Coords: class {}, Marker: FakeMarker, ZoomControl: class {},
      MarkerImage: class {}, Size: class {}, Point: class {},
      CustomOverlay: class { content = document.createElement('div'); getContent() { return this.content; } setMap() {} setPosition() {} setZIndex() {} },
      ControlPosition: { RIGHT: 7 },
      event: { addListener: vi.fn(), removeListener: vi.fn() },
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
