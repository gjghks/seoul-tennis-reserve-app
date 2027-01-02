import { render, screen } from '@testing-library/react';
import { beforeAll, expect, it, vi } from 'vitest';
import LoginPrompt from './LoginPrompt';

vi.mock('next/navigation', () => ({ usePathname: () => window.location.pathname }));
vi.mock('@/contexts/ThemeContext', () => ({ useTheme: () => ({ isNeoBrutalism: true }) }));
vi.mock('@/lib/cn', () => ({ useThemeClass: () => (neo: string) => neo }));
beforeAll(() => { HTMLDialogElement.prototype.showModal = function () { this.open = true; }; });

it('로그인한 뒤 고른 코트가 담긴 주소로 돌아온다', () => {
  const address = `/records/new?courtName=${encodeURIComponent('잠실')}&district=${encodeURIComponent('송파구')}`;
  window.history.replaceState(null, '', address);
  render(<LoginPrompt isOpen onClose={() => {}} />);
  const href = screen.getByRole('link', { name: '로그인하기', hidden: true }).getAttribute('href')!;
  expect(new URL(href, 'http://x').searchParams.get('redirect')).toBe(address);
});
