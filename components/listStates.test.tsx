import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { SWRConfig, useSWRConfig } from 'swr';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ usePathname: () => '/', useRouter: () => ({ push: vi.fn() }), useSearchParams: () => new URLSearchParams(window.location.search) }));
vi.mock('@/lib/cn', () => ({ useThemeClass: () => (neo: string) => neo, cn: (...c: unknown[]) => c.filter(Boolean).join(' ') }));
vi.mock('react-simple-pull-to-refresh', () => ({ default: ({ children }: { children: React.ReactNode }) => children }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' }, loading: false }) }));
vi.mock('@/contexts/ThemeContext', () => ({ useTheme: () => ({ isNeoBrutalism: true }) }));
vi.mock('@/components/profile/ProfileGate', () => ({ default: ({ children }: { children: React.ReactNode }) => children }));
vi.mock('@/components/ui/Skeleton', () => ({ default: () => null }));
vi.mock('@/components/records/RecordStats', () => ({ default: () => null }));
vi.mock('@/components/records/EmptyRecords', () => ({ default: () => <p>빈 목록</p> }));
vi.mock('@/components/matching/MatchingPostCard', () => ({ default: ({ post }: { post: { id: string } }) => <div>{post.id}</div> }));
vi.mock('@/components/records/RecordCard', () => ({ default: ({ record }: { record: { id: string } }) => <div>{record.id}</div> }));
vi.mock('@/components/transfers/TransferCard', () => ({ default: ({ transfer }: { transfer: { id: string } }) => <div>{transfer.id}</div> }));
vi.mock('@/components/ladder/RankCard', () => ({ default: ({ player }: { player: { user_id: string } }) => <div>{player.user_id}</div> }));
vi.mock('@/lib/hooks/useEloHistory', () => ({ useEloHistory: () => ({ history: [], mutate: vi.fn() }) }));
vi.mock('@/lib/hooks/useLadderProfile', () => ({ useLadderProfile: () => ({ profile: null, isLoading: false, mutate: vi.fn() }) }));

import LadderContent from '@/components/ladder/LadderContent';
import MatchingContent from '@/components/matching/MatchingContent';
import RecordsContent from '@/components/records/RecordsContent';
import TransfersContent from '@/components/transfers/TransfersContent';

const LISTS = [
  ['매칭', MatchingContent, '/api/matching', 'posts', 'id', 20],
  ['경기 기록', RecordsContent, '/api/records', 'records', 'id', 20],
  ['양도', TransfersContent, '/api/transfers', 'transfers', 'id', 20],
  ['래더', LadderContent, '/api/ladder', 'players', 'user_id', 50],
] as const;

const fetchMock = vi.fn();
const Refresh = ({ path }: { path: string }) => {
  const { mutate } = useSWRConfig();
  return <button type="button" onClick={() => { mutate((key) => typeof key === 'string' && key.startsWith(path)).catch(() => {}); }}>당겨서 새로고침</button>;
};
const refresh = () => fireEvent.click(screen.getByRole('button', { name: '당겨서 새로고침' }));
const fail = { ok: false, status: 500, json: async () => ({ error: 'x' }) };
const serve = (key: string, id: string, count: (offset: number) => number) =>
  fetchMock.mockImplementation(async (url: string) => {
    const offset = Number(new URL(url, 'http://x').searchParams.get('offset'));
    const n = count(offset);
    return { ok: true, json: async () => ({ [key]: n ? [{ [id]: `글${offset}` }] : [], total: n }) };
  });
const show = (List: React.ComponentType, path: string) =>
  render(<SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0, shouldRetryOnError: false }}><Refresh path={path} /><List /></SWRConfig>);

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock.mockReset());
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

it.each(LISTS)('%s: 새로고침에 실패해도 보이던 목록을 남기고 알린다', async (_, List, path, key, id) => {
  serve(key, id, () => 1);
  show(List, path);
  await screen.findByText('글0');
  fetchMock.mockResolvedValue(fail);
  refresh();
  expect((await screen.findByRole('alert')).textContent).toContain('새로고침하지 못했습니다');
  expect(screen.getByText('글0')).toBeTruthy();

  serve(key, id, () => 1);
  fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
  await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  expect(screen.getByText('글0')).toBeTruthy();
});

it.each(LISTS)('%s: 처음부터 받지 못하면 없다고 하지 않고 다시 시도할 수 있다', async (_, List, path, key, id) => {
  fetchMock.mockResolvedValue(fail);
  show(List, path);
  const alert = await screen.findByRole('alert');
  expect(alert.textContent).toContain('불러오지 못했습니다');
  expect(alert.textContent).not.toMatch(/Failed/);
  expect(document.body.textContent).not.toMatch(/없습니다|빈 목록/);

  serve(key, id, () => 1);
  fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
  await screen.findByText('글0');
});

it.each(LISTS)('%s: 보던 쪽이 없어지면 첫 쪽으로 돌아간다', async (_, List, path, key, id, size) => {
  serve(key, id, () => size + 1);
  show(List, path);
  await screen.findByText('글0');
  fireEvent.click(screen.getByRole('button', { name: '다음' }));
  await screen.findByText(`글${size}`);
  serve(key, id, (offset) => (offset ? 0 : 1));
  refresh();
  await screen.findByText('글0');
  expect(screen.queryByRole('alert')).toBeNull();
  // 첫 쪽은 방금 받았어도 다시 받아, 없어진 쪽으로 가는 버튼을 남기지 않는다.
  await waitFor(() => expect(screen.queryByText('1 / 2')).toBeNull());

  // 글이 다시 늘면 그 쪽을 새로 받아 보여준다.
  serve(key, id, () => size + 1);
  refresh();
  await screen.findByText('1 / 2');
  fireEvent.click(screen.getByRole('button', { name: '다음' }));
  await screen.findByText(`글${size}`);
});

it.each(LISTS)('%s: 다시 시도하는 동안에도 안내와 버튼이 그대로 있다', async (_, List, path) => {
  fetchMock.mockResolvedValueOnce(fail).mockReturnValueOnce(new Promise(() => {}));
  show(List, path);
  const alert = await screen.findByRole('alert');
  const button = screen.getByRole('button', { name: '다시 시도' });
  button.focus();
  fireEvent.click(button);
  await waitFor(() => expect(button.textContent).toBe('다시 시도 중'));
  expect(alert.isConnected).toBe(true);
  expect(document.activeElement).toBe(button);
  fireEvent.click(button);
  expect(fetchMock).toHaveBeenCalledTimes(2);
});

it.each(LISTS)('%s: 다음 쪽을 받지 못하면 첫 쪽으로 돌아갈 수 있다', async (_, List, path, key, id, size) => {
  serve(key, id, () => size + 1);
  show(List, path);
  await screen.findByText('글0');
  expect(screen.queryByRole('button', { name: '첫 페이지로' })).toBeNull();
  fetchMock.mockResolvedValue(fail);
  fireEvent.click(screen.getByRole('button', { name: '다음' }));
  await screen.findByRole('alert');
  fireEvent.click(screen.getByRole('button', { name: '첫 페이지로' }));
  await screen.findByText('글0');
});

it('매칭: 모든 상태를 고르면 서버에 모든 상태를 달라고 한다', async () => {
  serve('posts', 'id', () => 1);
  show(MatchingContent, '/api/matching');
  await screen.findByText('글0');
  fireEvent.change(screen.getByDisplayValue('모집중'), { target: { value: (screen.getByRole('option', { name: /^모든 상태/ }) as HTMLOptionElement).value } });
  await waitFor(() => expect(String(fetchMock.mock.lastCall![0])).toContain('status=all'));
});
