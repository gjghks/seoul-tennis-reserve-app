import { fireEvent, render } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import KakaoShareButton from './KakaoShareButton';

vi.mock('@/lib/cn', () => ({ useThemeClass: () => (_: string, minimal: string) => minimal, cn: (...c: unknown[]) => c.filter(Boolean).join(' ') }));
vi.mock('@/contexts/ToastContext', () => ({ useToast: () => ({ showToast: vi.fn() }) }));
afterEach(() => { delete (window as { Kakao?: unknown }).Kakao; });

it.each([
  ['사이트 사진', '/images/courts/odong-tennis.jpg', 'https://seoul-tennis.com/images/courts/odong-tennis.jpg'],
  ['사진 없음', undefined, 'https://seoul-tennis.com/opengraph-image'],
  ['다른 주소', 'https://example.com/a.png', 'https://example.com/a.png'],
  ['큰 공식 사진은 줄인 사진', 'https://yeyak.seoul.go.kr/web/common/file/FileDown.do?file_id=1', 'https://seoul-tennis.com/_next/image?url=https%3A%2F%2Fyeyak.seoul.go.kr%2Fweb%2Fcommon%2Ffile%2FFileDown.do%3Ffile_id%3D1&w=828&q=75'],
])('카카오톡에는 도메인이 있는 사진 주소를 보낸다: %s', (_, imageUrl, sent) => {
  const sendDefault = vi.fn();
  (window as { Kakao?: unknown }).Kakao = { isInitialized: () => true, init: vi.fn(), Share: { sendDefault, cleanup: vi.fn() } };
  const { getByRole } = render(<KakaoShareButton title="t" description="d" url="https://seoul-tennis.com/x" imageUrl={imageUrl} />);
  fireEvent.click(getByRole('button'));
  expect(sendDefault.mock.lastCall?.[0].content.imageUrl).toBe(sent);
});
