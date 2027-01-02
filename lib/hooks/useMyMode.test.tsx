import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { useMyMode } from './useMyMode';

const nav = vi.hoisted(() => ({ search: '', listeners: new Set<() => void>() }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u' } }) }));
vi.mock('next/navigation', async () => {
  const { useSyncExternalStore } = await import('react');
  return { useSearchParams: () => new URLSearchParams(useSyncExternalStore((f) => { nav.listeners.add(f); return () => nav.listeners.delete(f); }, () => nav.search)) };
});
// Next는 replaceState로 바꾼 주소도 useSearchParams에 알린다.
const go = (path: string) => { window.history.pushState(null, '', path); nav.search = window.location.search; nav.listeners.forEach((f) => f()); };
const toFirstPage = vi.fn();
function List() {
  const [mine, setMine, follow] = useMyMode(toFirstPage);
  return <>{follow}<button onClick={() => setMine(true)}>내 글</button><button onClick={() => setMine(false)}>전체</button><p>{mine ? '내 것만' : '모두'}</p></>;
}
beforeEach(() => { go('/matching'); toFirstPage.mockClear(); });

it('메뉴로 주소에서 my=1이 빠지면 전체 목록과 첫 쪽으로 돌아간다', () => {
  go('/matching?my=1');
  render(<List />);
  expect(screen.getByText('내 것만')).toBeTruthy();
  toFirstPage.mockClear();
  act(() => go('/matching'));
  expect(screen.getByText('모두')).toBeTruthy();
  expect(toFirstPage).toHaveBeenCalled();
});
it('누른 단추를 주소에 남겨 뒤로 와도 같은 목록이 보인다', () => {
  go('/matching?my=1&x=2');
  render(<List />);
  fireEvent.click(screen.getByText('전체'));
  expect(window.location.search).toBe('?x=2');
  expect(screen.getByText('모두')).toBeTruthy();
  fireEvent.click(screen.getByText('내 글'));
  expect(window.location.search).toBe('?x=2&my=1');
  expect(screen.getByText('내 것만')).toBeTruthy();
});
