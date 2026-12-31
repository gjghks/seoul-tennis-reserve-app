import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { SWRConfig } from 'swr';
import { beforeEach, expect, it, vi } from 'vitest';
import FavoriteCourtSection from '@/components/favorite/FavoriteCourtSection';
import FavoriteButton from '@/components/favorite/FavoriteButton';
import { useFavorites } from './useFavorites';

type Row = { id: string; user_id: string; svc_id: string; svc_name: string; district: string; place_name: string; created_at: string };
const db = vi.hoisted(() => ({ toast: vi.fn(), rows: [] as unknown[], reads: 0, fail: false, hold: null as Promise<void> | null, user: { id: 'u1' } as { id: string } | null }));

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: db.user, loading: false }) }));
vi.mock('@/contexts/ToastContext', () => ({ useToast: () => ({ showToast: db.toast }) }));
vi.mock('@/lib/cn', () => ({ useThemeClass: () => (neo: string) => neo, cn: (...names: unknown[]) => names.filter(Boolean).join(' ') }));
vi.mock('@/contexts/ThemeContext', () => ({ useTheme: () => ({ isNeoBrutalism: true }) }));
vi.mock('@/contexts/TennisDataContext', () => ({ useTennisData: () => ({ courts: [], isLoading: false }) }));
vi.mock('next/navigation', () => ({ usePathname: () => '/' }));
vi.mock('@/components/auth/LoginPrompt', () => ({ default: () => null }));
vi.mock('@/lib/supabase', () => ({
  supabase: { from: () => ({
    select: () => ({ eq: (_: string, userId: string) => ({ order: async () => {
      db.reads++;
      if (db.hold) await db.hold;
      return db.fail ? { data: null, error: new Error('offline') } : { data: (db.rows as Row[]).filter((r) => r.user_id === userId), error: null };
    } }) }),
    insert: ([values]: Partial<Row>[]) => ({ select: () => ({ single: async () => {
      const row = { id: `f${db.rows.length + 1}`, created_at: '', ...values };
      db.rows = [row, ...db.rows];
      return { data: row, error: null };
    } }) }),
    delete: () => ({ eq: () => ({ in: async (_: string, ids: string[]) => {
      db.rows = (db.rows as Row[]).filter((r) => !ids.includes(r.id));
      return { error: null };
    } }) }),
  }) },
}));

const row = (id: string, name: string, user = 'u1'): Row => ({ id, user_id: user, svc_id: `S${id}`, svc_name: name, district: '중구', place_name: name, created_at: '' });
const seen: string[] = [];
const List = () => {
  const { favorites, loading, error } = useFavorites();
  const text = loading ? 'loading' : error ? 'error' : favorites.map((f) => f.svc_name).join(',') || 'empty';
  seen.push(text);
  return <p data-testid="list">{text}</p>;
};
const page = (children: React.ReactNode, errorRetryInterval = 60_000) => (
  <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0, focusThrottleInterval: 0, errorRetryInterval }}>{children}</SWRConfig>
);
const list = () => screen.getByTestId('list').textContent;
const returnToTab = () => act(async () => { document.dispatchEvent(new Event('visibilitychange')); });

beforeEach(() => {
  Object.assign(db, { rows: [row('1', '장충')], reads: 0, fail: false, hold: null, user: { id: 'u1' } });
  seen.length = 0;
  db.toast.mockClear();
});

it('refreshes quietly when the tab returns, without going back to the loading state', async () => {
  render(page(<List />));
  await waitFor(() => expect(list()).toBe('장충'));
  await new Promise((resolve) => setTimeout(resolve, 5));
  seen.length = 0;
  db.rows = [row('2', '목동'), ...db.rows]; // 다른 탭에서 추가
  await returnToTab();
  await waitFor(() => expect(list()).toBe('목동,장충'));
  expect(seen).not.toContain('loading');
});

it('keeps the list when a background refresh fails', async () => {
  render(page(<List />));
  await waitFor(() => expect(list()).toBe('장충'));
  await new Promise((resolve) => setTimeout(resolve, 5));
  db.fail = true;
  await returnToTab();
  await waitFor(() => expect(db.reads).toBe(2));
  expect(list()).toBe('장충');
});

it('reports a failed first load', async () => {
  db.fail = true;
  render(page(<List />));
  await waitFor(() => expect(list()).toBe('error'));
});

it('never shows one member the list of another', async () => {
  db.rows = [row('1', '장충'), row('2', '목동', 'u2')];
  const view = render(page(<List />));
  await waitFor(() => expect(list()).toBe('장충'));
  seen.length = 0;
  db.user = { id: 'u2' };
  view.rerender(page(<List />));
  await waitFor(() => expect(list()).toBe('목동'));
  expect(seen).not.toContain('장충');
  db.user = null;
  view.rerender(page(<List />));
  expect(list()).toBe('empty');
});

it('reads the list once for the list and every button, and keeps them in step', async () => {
  render(page(<><List /><FavoriteButton svcId="S1" svcName="장충" district="중구" placeName="장충" /></>));
  const button = () => screen.getByRole('button');
  await waitFor(() => expect(button().getAttribute('aria-pressed')).toBe('true'));
  expect(db.reads).toBe(1);
  fireEvent.click(button());
  await waitFor(() => expect(button().getAttribute('aria-pressed')).toBe('false'));
  expect(list()).toBe('empty');
  await waitFor(() => expect(button()).toHaveProperty('disabled', false));
  fireEvent.click(button());
  await waitFor(() => expect(button().getAttribute('aria-pressed')).toBe('true'));
  expect(list()).toBe('장충');
});

it('does not accept a click before it knows whether the court is saved', async () => {
  let release = () => {};
  db.hold = new Promise((resolve) => { release = resolve; });
  render(page(<FavoriteButton svcId="S1" svcName="장충" district="중구" placeName="장충" />));
  expect(screen.getByRole('button')).toHaveProperty('disabled', true);
  await act(async () => release());
  await waitFor(() => expect(screen.getByRole('button')).toHaveProperty('disabled', false));
  expect(db.rows).toHaveLength(1);
});

it('recovers by itself after a failed first load, also on the next page, without flashing', async () => {
  db.fail = true;
  const view = render(page(<List key="home" />, 20));
  await waitFor(() => expect(list()).toBe('error'));
  view.rerender(page(<List key="my" />, 20)); // 화면 이동
  seen.length = 0;
  db.fail = false;
  await waitFor(() => expect(list()).toBe('장충'));
  expect(seen).not.toContain('loading');
});

it('does not try to save a court again when it could not tell that it was saved', async () => {
  db.fail = true;
  render(page(<FavoriteButton svcId="S1" svcName="장충" district="중구" placeName="장충" />));
  const button = () => screen.getByRole('button');
  await waitFor(() => expect(button()).toHaveProperty('disabled', false));
  fireEvent.click(button());
  await waitFor(() => expect(db.toast).toHaveBeenCalledWith(expect.stringContaining('오류'), 'error'));
  expect(db.rows).toHaveLength(1);
  db.fail = false;
  await waitFor(() => expect(button()).toHaveProperty('disabled', false));
  fireEvent.click(button());
  await waitFor(() => expect(button().getAttribute('aria-pressed')).toBe('true'));
  expect(db.toast).toHaveBeenLastCalledWith('이미 즐겨찾기에 있는 테니스장입니다', 'info');
  expect(db.rows).toHaveLength(1);
});

it('says the list failed to load instead of claiming there are no favorites', async () => {
  db.fail = true;
  render(page(<FavoriteCourtSection />));
  const retry = await screen.findByRole('button', { name: '다시 시도' });
  expect(screen.queryByText(/아직 즐겨찾기한/)).toBeNull();
  db.fail = false;
  fireEvent.click(retry);
  expect((await screen.findAllByText('장충')).length).toBeGreaterThan(0);
});
