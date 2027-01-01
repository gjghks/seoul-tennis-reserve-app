import { createEvent, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

const nav = vi.hoisted(() => ({ pathname: '/' }));
vi.mock('next/navigation', () => ({ usePathname: () => nav.pathname }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: null, loading: false, signOut: vi.fn() }) }));
vi.mock('@/contexts/ToastContext', () => ({ useToast: () => ({ showToast: vi.fn() }) }));
vi.mock('@/contexts/PWAInstallContext', () => ({ usePWAInstall: () => ({}) }));
vi.mock('@/lib/hooks/useUserProfile', () => ({ useUserProfile: () => ({ profile: null, isLoading: false }) }));
vi.mock('@/lib/hooks/useTennisProfile', () => ({ useTennisProfile: () => ({ profile: null, isLoading: false }) }));
vi.mock('@/components/layout/AppearanceControls', () => ({ default: () => null }));
vi.mock('@/lib/cn', () => ({ useThemeClass: () => (_: string, minimal: string) => minimal, cn: (...c: unknown[]) => c.filter(Boolean).join(' ') }));
// next/link처럼 onClick에서 막은 클릭은 이동하지 않는다.
vi.mock('next/link', () => ({ default: ({ children, ...props }: React.ComponentProps<'a'>) => <a {...props}>{children}</a> }));

import ProfileGate from '@/components/profile/ProfileGate';
import HeaderAuth from './HeaderAuth';
import MoreMenu from './MoreMenu';

const staysOnPage = (link: HTMLElement) => {
  const click = createEvent.click(link);
  fireEvent(link, click);
  return click.defaultPrevented;
};
beforeEach(() => { nav.pathname = '/login'; });

// 로그인 화면의 주소에는 돌아갈 화면이나 실패한 이유가 들어 있다.
it('로그인 화면에서 상단 로그인을 눌러도 주소를 바꾸지 않는다', () => {
  render(<HeaderAuth />);
  expect(staysOnPage(screen.getByRole('link', { name: '로그인' }))).toBe(true);
});

it('로그인 화면에서 더보기의 로그인을 누르면 메뉴만 닫는다', () => {
  const onClose = vi.fn();
  const { container } = render(<MoreMenu isOpen onClose={onClose} />);
  expect(staysOnPage(container.ownerDocument.querySelector<HTMLElement>('a[href^="/login"]')!)).toBe(true);
  expect(onClose).toHaveBeenCalled();
});

it('다른 화면에서는 로그인한 뒤 그 화면으로 돌아온다', () => {
  nav.pathname = '/matching';
  render(<><HeaderAuth /><ProfileGate feature="matching">내용</ProfileGate></>);
  expect(screen.getByRole('link', { name: '로그인' })).toHaveAttribute('href', '/login?redirect=%2Fmatching');
  expect(screen.getByRole('link', { name: '로그인하기' })).toHaveAttribute('href', '/login?redirect=%2Fmatching');
});
