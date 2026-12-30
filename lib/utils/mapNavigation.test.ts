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
