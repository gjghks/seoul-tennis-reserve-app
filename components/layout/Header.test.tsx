import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ usePathname: () => '/' }));
vi.mock('next/dynamic', () => ({ default: () => () => <button type="button">로그인</button> }));
vi.mock('@/lib/cn', () => ({ useThemeClass: () => (_: string, minimal: string) => minimal, cn: (...c: unknown[]) => c.filter(Boolean).join(' ') }));

import Header from './Header';

const more = () => screen.getByRole('button', { name: '더보기' });
const isOpen = () => more().getAttribute('aria-expanded') === 'true';

beforeEach(() => {
  render(<Header />);
  fireEvent.click(more());
});

it('Esc로 닫으면 초점이 더보기 버튼으로 돌아온다', () => {
  const item = screen.getByRole('link', { name: '캘린더' });
  item.focus();
  fireEvent.keyDown(item, { key: 'Escape' });
  expect(isOpen()).toBe(false);
  expect(document.activeElement).toBe(more());
});

it('초점이 메뉴 밖으로 나가면 닫고, 안에서 옮길 때는 열어 둔다', () => {
  act(() => more().focus());
  act(() => screen.getByRole('link', { name: '래더' }).focus());
  act(() => screen.getByRole('link', { name: '캘린더' }).focus());
  expect(isOpen()).toBe(true);
  act(() => screen.getByRole('button', { name: '로그인' }).focus());
  expect(isOpen()).toBe(false);
});
