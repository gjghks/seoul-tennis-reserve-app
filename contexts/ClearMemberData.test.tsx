import { render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import useSWR, { SWRConfig } from 'swr';

let user: { id: string } | null = null;
let loading = false;
const reload = vi.hoisted(() => vi.fn());
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user, loading }) }));
vi.mock('@/lib/signOutCleanup', () => ({ reloadPage: reload }));

import ClearMemberData from './ClearMemberData';

const load = vi.fn(async () => (user ? `${user.id}의 연락처` : '비공개'));
function Page() {
  const { data } = useSWR('/api/matching/p1', load, { revalidateOnFocus: false });
  return <p>{data ?? '불러오는 중'}</p>;
}
const provider = () => new Map();
const tree = () => <SWRConfig value={{ provider, dedupingInterval: 0 }}><ClearMemberData /><Page /></SWRConfig>;
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

beforeEach(() => {
  load.mockClear();
  reload.mockClear();
  user = { id: 'u1' };
  loading = false;
});

it('로그아웃하면 이전 회원의 데이터를 지우고, 같은 회원이 다시 로그인하면 다시 불러온다', async () => {
  const { rerender } = render(tree());
  await screen.findByText('u1의 연락처');
  user = null;
  rerender(tree());
  await waitFor(() => expect(screen.queryByText('u1의 연락처')).toBeNull());
  await screen.findByText('비공개');
  user = { id: 'u1' };
  rerender(tree());
  await screen.findByText('u1의 연락처');
  // 쓰던 글이 사라지지 않도록 페이지는 그대로 둔다.
  expect(reload).not.toHaveBeenCalled();
});

it.each([[[{ id: 'u2' }]], [[null, { id: 'u2' }]]])('다른 회원으로 바뀌면 입력하던 내용까지 비우도록 페이지를 새로 연다 %#', async (steps) => {
  const { rerender } = render(tree());
  await screen.findByText('u1의 연락처');
  for (const next of steps) {
    user = next;
    rerender(tree());
    await settle();
  }
  expect(reload).toHaveBeenCalledTimes(1);
});

it('로그인 확인이 끝나거나 같은 회원이 다시 알려질 때는 다시 불러오지 않는다', async () => {
  user = null;
  loading = true;
  const { rerender } = render(tree());
  await screen.findByText('비공개');
  loading = false;
  user = { id: 'u1' };
  rerender(tree());
  user = { id: 'u1' };
  rerender(tree());
  await settle();
  expect(load).toHaveBeenCalledTimes(1);
  expect(reload).not.toHaveBeenCalled();
});
