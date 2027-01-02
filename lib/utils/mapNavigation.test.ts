// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { openMapApp } from './mapNavigation';

const dest = { lat: 37.5512, lng: 126.9882, name: '남산' };
let opened: string[];

function phone(position: { latitude: number; longitude: number } | null) {
  vi.stubGlobal('navigator', {
    userAgent: 'Mozilla/5.0 (Linux; Android 14)',
    geolocation: {
      getCurrentPosition: (ok: (p: unknown) => void, fail: () => void) => (position ? ok({ coords: position }) : fail()),
    },
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  opened = [];
  vi.stubGlobal('document', { hidden: false });
  vi.stubGlobal('window', { isSecureContext: true, location: { set href(url: string) { opened.push(url); } } });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it.each([
  ['with', { latitude: 37.5663, longitude: 126.9779 }, 'sp=37.5663,126.9779&ep=37.5512,126.9882&by=car'],
  ['without', null, 'ep=37.5512,126.9882&by=car'],
])('falls back to Kakao web directions over https %s the current position', async (_label, position, query) => {
  phone(position);
  await openMapApp('kakao', dest);
  vi.advanceTimersByTime(1500);
  expect(opened).toEqual([`kakaomap://route?${query}`, `https://m.map.kakao.com/scheme/route?${query}`]);
});

it.each([
  ['naver', 'https://map.naver.com/p/directions/-/126.9882,37.5512,%EB%82%A8%EC%82%B0,0,PLACE_POI/-/car?c=126.9882,37.5512,15,0,0,0,dh'],
  ['kakao', 'https://map.kakao.com/link/to/%EB%82%A8%EC%82%B0,37.5512,126.9882'],
] as const)('opens the %s web map inside the click, without asking for the position', (provider, url) => {
  const getCurrentPosition = vi.fn();
  vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', platform: 'MacIntel', maxTouchPoints: 5, geolocation: { getCurrentPosition } });
  const open = vi.fn(() => ({}));
  Object.assign(window, { open });
  void openMapApp(provider, dest);
  expect(open).toHaveBeenCalledWith(url, '_blank');
  expect(getCurrentPosition).not.toHaveBeenCalled();
  expect(opened).toEqual([]);
});

it('goes to the map in the same tab when the new tab is blocked', () => {
  vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)' });
  Object.assign(window, { open: () => null });
  void openMapApp('kakao', dest);
  expect(opened).toEqual(['https://map.kakao.com/link/to/%EB%82%A8%EC%82%B0,37.5512,126.9882']);
});
