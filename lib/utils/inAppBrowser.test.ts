// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest';
import { canOpenExternalBrowser, openInExternalBrowser } from './inAppBrowser';

const ANDROID = 'Mozilla/5.0 (Linux; Android 14; SM-S911N; wv) AppleWebKit/537.36 Chrome/130.0 Mobile Safari/537.36';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148';
const url = 'https://seoul-tennis.com/login?redirect=%2Fmy';

afterEach(() => vi.unstubAllGlobals());

it.each([
  ['안드로이드 카카오톡', `${ANDROID} KAKAOTALK 10.0`, 'intent://seoul-tennis.com/login?redirect=%2Fmy#Intent;scheme=https;package=com.android.chrome;end'],
  ['안드로이드 네이버', `${ANDROID} NAVER(inapp; search; 1000)`, 'intent://seoul-tennis.com/login?redirect=%2Fmy#Intent;scheme=https;package=com.android.chrome;end'],
  ['아이폰 카카오톡', `${IPHONE} KAKAOTALK 10.0`, `kakaotalk://web/openExternal?url=${encodeURIComponent(url)}`],
  ['아이폰 네이버', `${IPHONE} Safari/604.1 NAVER(inapp; search; 1000)`, null],
  ['아이폰 인스타그램', `${IPHONE} Instagram 300.0`, null],
])('기기에 맞는 방법으로만 기본 브라우저를 연다: %s', (_, userAgent, expected) => {
  const location = { href: '' };
  vi.stubGlobal('navigator', { userAgent });
  vi.stubGlobal('window', { location });
  expect(canOpenExternalBrowser()).toBe(expected !== null);
  openInExternalBrowser(url);
  expect(location.href).toBe(expected ?? '');
});
