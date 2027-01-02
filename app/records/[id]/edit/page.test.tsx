import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { SWRConfig } from 'swr';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ user: { id: 'me' } as { id: string } | null, push: vi.fn(), back: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: m.push, back: m.back }), useParams: () => ({ id: 'r1' }) }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: m.user, loading: false }) }));
vi.mock('@/lib/signOutCleanup', () => ({ reloadPage: vi.fn() }));
vi.mock('@/lib/cn', () => ({ useThemeClass: () => (_: string, min: string) => min, cn: (...c: unknown[]) => c.filter(Boolean).join(' ') }));
vi.mock('@/components/auth/LoginPrompt', () => ({ default: () => null }));
vi.mock('@/components/records/RecordForm', () => ({
  default: ({ initialData, onCancel }: { initialData: { notes: string }; onCancel: () => void }) => (
    <><input aria-label="메모" defaultValue={initialData.notes} /><button type="button" onClick={onCancel}>취소</button></>
  ),
}));

import ClearMemberData from '@/contexts/ClearMemberData';
import EditRecordPage from './page';

const fetchMock = vi.fn();
beforeEach(() => {
  m.user = { id: 'me' };
  fetchMock.mockReset().mockImplementation(async () => (m.user
    ? Response.json({ record: { id: 'r1', notes: '저장된 메모' } })
    : Response.json({ error: 'x' }, { status: 401 })));
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

const provider = () => new Map();
const tree = () => <SWRConfig value={{ provider, dedupingInterval: 0, shouldRetryOnError: false }}><ClearMemberData /><EditRecordPage /></SWRConfig>;

it('고치는 중에 로그인이 풀렸다가 다시 로그인해도 쓰던 내용이 남는다', async () => {
  const { rerender } = render(tree());
  fireEvent.change(await screen.findByLabelText('메모'), { target: { value: '새 메모' } });
  for (const user of [null, { id: 'me' }]) {
    const calls = fetchMock.mock.calls.length;
    m.user = user;
    rerender(tree());
    await waitFor(() => expect(fetchMock.mock.calls.length).toBeGreaterThan(calls));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(screen.getByLabelText<HTMLInputElement>('메모').value).toBe('새 메모');
    expect(screen.queryAllByText(/로그인이 풀렸습니다/)).toHaveLength(user ? 0 : 1);
  }
});

it('처음부터 로그인하지 않았으면 로그인하라고 한다', () => {
  m.user = null;
  render(tree());
  expect(screen.getByText('로그인이 필요합니다')).toBeTruthy();
});

it('취소하면 그 기록으로 간다', async () => {
  render(tree());
  fireEvent.click(await screen.findByRole('button', { name: '취소' }));
  expect(m.push).toHaveBeenCalledWith('/records/r1');
  expect(m.back).not.toHaveBeenCalled();
});
