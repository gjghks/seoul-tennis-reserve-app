import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const nav = vi.hoisted(() => ({ pathname: '/login' }));
vi.mock('next/navigation', () => ({ usePathname: () => nav.pathname }));
vi.mock('@/contexts/ThemeContext', () => ({ useTheme: () => ({ isNeoBrutalism: true }) }));
import NavigationProgress from './NavigationProgress';

const bar = () => document.querySelector('[style*="z-index: 9999"]');
const view = (href: string) => (
  <div onClick={(e) => e.preventDefault()}>
    <NavigationProgress />
    <a href={href}>이동</a>
  </div>
);

beforeEach(() => {
  nav.pathname = '/login';
  window.history.replaceState(null, '', '/login');
  vi.stubGlobal('scrollTo', vi.fn());
});
afterEach(() => vi.unstubAllGlobals());

it.each(['tel:02-2180-3778', 'sms:010', '/login?redirect=%2Flogin', '#top', 'https://example.com/a'])('%s은 페이지를 옮기지 않아 막대를 띄우지 않는다', (href) => {
  render(view(href));
  fireEvent.click(screen.getByText('이동'));
  expect(bar()).toBeNull();
});

it('다른 페이지로 가는 링크는 막대를 띄운다', () => {
  render(view('/matching?mine=1'));
  fireEvent.click(screen.getByText('이동'));
  expect(bar()).toBeTruthy();
});

it('검색 조건만 바꾸는 pushState는 막대를 띄우지 않는다', async () => {
  render(view('/'));
  await act(async () => { window.history.pushState(null, '', '/login?a=1'); await new Promise((r) => setTimeout(r, 5)); });
  expect(bar()).toBeNull();
  await act(async () => { window.history.pushState(null, '', '/matching'); await new Promise((r) => setTimeout(r, 5)); });
  expect(bar()).toBeTruthy();
});

it('뒤로 가기가 같은 페이지에 머물렀으면 다음 이동은 맨 위에서 시작한다', () => {
  const { rerender } = render(view('/'));
  act(() => { window.dispatchEvent(new PopStateEvent('popstate')); });
  nav.pathname = '/matching';
  rerender(view('/'));
  expect(window.scrollTo).toHaveBeenCalledWith(0, 0);
});
