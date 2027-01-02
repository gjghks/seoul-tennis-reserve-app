import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ usePathname: () => '/' }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: null }) }));
vi.mock('@/components/layout/AppearanceControls', () => ({ default: () => null }));
vi.mock('@/lib/cn', () => ({ useThemeClass: () => (_: string, minimal: string) => minimal }));

import BottomNav from '@/components/layout/BottomNav';
import { PWAInstallProvider, usePWAInstall } from './PWAInstallContext';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)';
const showModal = vi.fn(function (this: HTMLDialogElement) {
  this.open = true;
  this.querySelector('button')?.focus();
});

function Opener() {
  const { isIOSSafari, requestInstall } = usePWAInstall();
  return <button type="button" onClick={() => requestInstall('알림은 앱에서 받습니다')}>{isIOSSafari ? 'Safari' : '다른 브라우저'}</button>;
}
const openGuide = (userAgent: string) => {
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(userAgent);
  render(<PWAInstallProvider><Opener /></PWAInstallProvider>);
  const opener = screen.getByRole('button');
  opener.focus();
  fireEvent.click(opener);
  return opener;
};

beforeEach(() => {
  showModal.mockClear();
  HTMLDialogElement.prototype.showModal = showModal;
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it.each([
  ['Safari', `${IPHONE} Version/18.0 Mobile/15E148 Safari/604.1`, 'Safari', /^공유 버튼/],
  ['Chrome', `${IPHONE} CriOS/130.0 Mobile/15E148 Safari/604.1`, '다른 브라우저', /^이 브라우저의 공유 버튼/],
  ['네이버 앱', `${IPHONE} Version/18.0 Mobile/15E148 Safari/604.1 NAVER(inapp; search; 1000)`, '다른 브라우저', /^이 페이지를 Safari로/],
])('아이폰에서 쓰는 브라우저에 맞게 안내한다: %s', (_, userAgent, detected, firstStep) => {
  expect(openGuide(userAgent).textContent).toBe(detected);
  expect(screen.getAllByRole('listitem')[0].textContent?.slice(1)).toMatch(firstStep);
  expect(screen.getByText('알림은 앱에서 받습니다')).toBeTruthy();
  expect(screen.queryByText(/Safari 브라우저에서만|하단 가운데/)).toBeNull();
});

it('안내를 모달로 열고, 닫으면 누른 버튼으로 돌아간다', () => {
  const opener = openGuide(IPHONE);
  expect(showModal).toHaveBeenCalledTimes(1);
  expect(document.activeElement).toBe(screen.getByRole('button', { name: '닫기' }));
  fireEvent(screen.getByRole('dialog'), new Event('close'));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(document.activeElement).toBe(opener);
});

it('더보기에서 열어도 초점이 안내에 남고, 닫으면 더보기 버튼으로 돌아간다', async () => {
  const frame = () => act(async () => { await new Promise((resolve) => requestAnimationFrame(resolve)); });
  render(<PWAInstallProvider><BottomNav /></PWAInstallProvider>);
  const more = screen.getByRole('button', { name: /더보기/ });
  more.focus();
  fireEvent.click(more);
  await frame();
  const install = screen.getByRole('button', { name: /홈 화면에 앱 설치/ });
  install.focus();
  fireEvent.click(install);
  await frame();
  const close = screen.getByRole('button', { name: '닫기' });
  expect(document.activeElement).toBe(close);
  fireEvent.click(close);
  expect(document.activeElement).toBe(more);
});
