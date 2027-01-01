import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('@/lib/cn', () => ({ useThemeClass: () => (neo: string) => neo }));
import VisitorCounter from './VisitorCounter';

const answer = (body: unknown) => vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => body })));
beforeEach(() => sessionStorage.clear());
afterEach(() => vi.unstubAllGlobals());

it.each([['처음 방문', false], ['다시 방문', true]])('숫자가 빠진 응답이면 방문자 수만 숨긴다 (%s)', async (_, visited) => {
  if (visited) sessionStorage.setItem('seoul-tennis-visited', '1');
  for (const body of [{}, null, { today: 3 }, { today: null, total: 5 }]) {
    answer(body);
    const view = render(<><VisitorCounter /><p>나머지 화면</p></>);
    await act(async () => {});
    expect(screen.getByText('나머지 화면')).toBeTruthy();
    expect(screen.queryByText(/오늘/)).toBeNull();
    view.unmount();
  }
});

it('방문자 수를 보여준다', async () => {
  answer({ today: 12, total: 3456 });
  render(<VisitorCounter />);
  expect(await screen.findByText('3,456')).toBeTruthy();
  expect(screen.getByText('12')).toBeTruthy();
});
