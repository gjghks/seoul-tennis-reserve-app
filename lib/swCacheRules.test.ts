import { describe, expect, it, vi } from 'vitest';
import { leaveCrossOriginToBrowser } from './swCacheRules';

const ORIGIN = 'https://seoul-tennis.com';
const fetchEvent = (url: string) => ({ request: { url }, stopImmediatePropagation: vi.fn() });

describe('leaveCrossOriginToBrowser', () => {
  it.each([
    'https://mts.kakaocdn.net/api/v1/tile/PNGSD02/v28_iqs62/latest/8/66/32.png',
    'https://www.gstatic.com/images/icon.png',
    'https://myproject.supabase.co/rest/v1/favorites',
    'https://www.seoul-tennis.com/x.png',
  ])('keeps the caching routes away from %s', (url) => {
    const event = fetchEvent(url);
    leaveCrossOriginToBrowser(event, ORIGIN);
    expect(event.stopImmediatePropagation).toHaveBeenCalledOnce();
  });

  it.each([`${ORIGIN}/map`, `${ORIGIN}/_next/image?url=https%3A%2F%2Fyeyak.seoul.go.kr%2Fa.jpg&w=640&q=75`])(
    'lets the caching routes handle %s',
    (url) => {
      const event = fetchEvent(url);
      leaveCrossOriginToBrowser(event, ORIGIN);
      expect(event.stopImmediatePropagation).not.toHaveBeenCalled();
    },
  );
});
