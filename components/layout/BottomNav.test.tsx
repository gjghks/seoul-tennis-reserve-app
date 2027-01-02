import { act, fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

const nav = vi.hoisted(() => ({ pathname: '/tournaments' }));
vi.mock('next/navigation', () => ({ usePathname: () => nav.pathname }));
vi.mock('@/lib/cn', () => ({ useThemeClass: () => (neo: string) => neo }));
vi.mock('@/components/layout/MoreMenu', () => ({ default: ({ isOpen }: { isOpen: boolean }) => (isOpen ? <div role="dialog" /> : null) }));
import BottomNav from './BottomNav';

const frame = () => act(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));

it.each([['/matching', '/matching'], ['/gangnam-gu/S1', '/']])('%s로 돌아가면 더보기를 닫고 다시 열지 않는다', async (back, next) => {
  nav.pathname = '/tournaments';
  const { rerender } = render(<BottomNav />);
  fireEvent.click(screen.getByRole('button', { name: '더보기' }));
  expect(screen.getByRole('dialog')).toBeTruthy();
  for (const pathname of [back, next]) {
    nav.pathname = pathname;
    rerender(<BottomNav />);
    await frame();
    expect(screen.queryByRole('dialog')).toBeNull();
  }
});
