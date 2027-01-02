import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { useListAddress } from './useListAddress';

const nav = vi.hoisted(() => ({ search: '', listeners: new Set<() => void>() }));
vi.mock('next/navigation', async () => {
  const { useSyncExternalStore } = await import('react');
  return { useSearchParams: () => new URLSearchParams(useSyncExternalStore((f) => { nav.listeners.add(f); return () => nav.listeners.delete(f); }, () => nav.search)) };
});
// Next는 replaceState로 바꾼 주소도 useSearchParams에 알린다.
const go = (path: string) => { window.history.pushState(null, '', path); nav.search = window.location.search; nav.listeners.forEach((f) => f()); };

const CHOICES = { district: ['', '중구', '강남구'], status: ['open', 'closed'] };
function List() {
  const { filters, offset, setFilter, setOffset, followAddress } = useListAddress(CHOICES, 20);
  return (
    <>
      {followAddress}
      <p>{`${filters.district || '모두'} ${filters.status} ${offset}`}</p>
      <button onClick={() => setFilter('status', 'closed')}>마감</button>
      <button onClick={() => setFilter('status', 'open')}>모집중</button>
      <button onClick={() => setOffset(offset + 20)}>다음</button>
      <button onClick={() => setOffset(0)}>처음</button>
    </>
  );
}
const press = (name: string) => fireEvent.click(screen.getByText(name));
beforeEach(() => go('/matching'));

it('고른 조건과 쪽을 주소에 남겨, 다시 열면 그대로 보인다', () => {
  const { unmount } = render(<List />);
  press('마감');
  press('다음');
  press('다음');
  expect(screen.getByText('모두 closed 40')).toBeTruthy();
  expect(window.location.search).toBe('?status=closed&page=3');
  unmount();
  go(window.location.pathname + window.location.search);
  render(<List />);
  expect(screen.getByText('모두 closed 40')).toBeTruthy();
});

it('조건을 바꾸면 첫 쪽부터 보이고, 처음 값과 다른 주소 값은 건드리지 않는다', () => {
  go('/matching?my=1&page=2');
  render(<List />);
  expect(screen.getByText('모두 open 20')).toBeTruthy();
  press('마감');
  expect(window.location.search).toBe('?my=1&status=closed');
  expect(screen.getByText('모두 closed 0')).toBeTruthy();
  press('모집중');
  expect(window.location.search).toBe('?my=1');
  press('다음');
  press('처음');
  expect(window.location.search).toBe('?my=1');
});

it('주소의 값이 목록에 없으면 처음 값으로 본다', () => {
  go('/matching?district=%EB%B6%80%EC%82%B0&status=x&page=-2');
  render(<List />);
  expect(screen.getByText('모두 open 0')).toBeTruthy();
});

it('메뉴로 조건 없는 주소를 열면 처음 상태로 돌아간다', () => {
  go('/matching?district=%EC%A4%91%EA%B5%AC&page=2');
  render(<List />);
  expect(screen.getByText('중구 open 20')).toBeTruthy();
  act(() => go('/matching'));
  expect(screen.getByText('모두 open 0')).toBeTruthy();
});
