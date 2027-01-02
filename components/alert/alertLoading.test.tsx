import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { SWRConfig } from 'swr';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { SeoulService } from '@/lib/seoulApi';

const m = vi.hoisted(() => ({ user: { id: 'u1' } as { id: string } | null, showToast: vi.fn(), session: vi.fn() }));
vi.mock('@/lib/supabase', () => ({ supabase: { auth: { getSession: m.session } } }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: m.user, loading: false }) }));
vi.mock('@/contexts/ToastContext', () => ({ useToast: () => ({ showToast: m.showToast }) }));
vi.mock('@/contexts/ThemeContext', () => ({ useTheme: () => ({ isNeoBrutalism: false }) }));
vi.mock('@/contexts/TennisDataContext', () => ({ useTennisData: () => ({ courts: [] }) }));
vi.mock('@/lib/cn', () => ({ useThemeClass: () => (_: string, min: string) => min, cn: (...c: unknown[]) => c.filter(Boolean).join(' ') }));
vi.mock('@/lib/hooks/usePushSubscription', () => ({ usePushSubscription: () => ({ isSubscribed: true, permission: 'granted', subscribe: vi.fn() }) }));
vi.mock('@/contexts/PWAInstallContext', () => ({ usePWAInstall: () => ({ platform: 'desktop', isInstalled: false, requestInstall: vi.fn() }) }));
vi.mock('@/components/auth/LoginPrompt', () => ({ default: ({ isOpen }: { isOpen: boolean }) => (isOpen ? <p>로그인 안내</p> : null) }));

import AlertSettingsSection from './AlertSettingsSection';
import CourtAlertButton from './CourtAlertButton';

const court = { SVCID: 'S1', SVCNM: '정릉테니스장', AREANM: '성북구', PLACENM: '정릉테니스장' } as SeoulService;
const row = { id: '1', alert_type: 'favorite_available', target_id: 'S1', target_name: '정릉테니스장', district_slug: 'seongbuk-gu', place_name: '정릉테니스장', enabled: true };
const ok = () => Response.json({ alerts: [row] });
const fail = () => Response.json({}, { status: 500 });
const fetchMock = vi.fn();
const posts = () => fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST').map(([, init]) => JSON.parse(init.body));
const show = (view: React.ReactNode) =>
  render(<SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0, shouldRetryOnError: false }}>{view}</SWRConfig>);
const bell = () => screen.getByRole<HTMLButtonElement>('button');

beforeEach(() => {
  m.user = { id: 'u1' };
  m.showToast.mockReset();
  m.session.mockReset().mockResolvedValue({ data: { session: {} }, error: null });
  vi.stubGlobal('fetch', fetchMock.mockReset());
});
afterEach(() => vi.unstubAllGlobals());

it('알림 목록을 받기 전에는 종을 누를 수 없다', async () => {
  let finish = (_: Response) => {};
  fetchMock.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
  show(<CourtAlertButton court={court} />);
  expect(bell().disabled).toBe(true);
  await waitFor(() => expect(fetchMock).toHaveBeenCalled());
  finish(ok());
  await waitFor(() => expect(bell().getAttribute('aria-pressed')).toBe('true'));
  expect(bell().disabled).toBe(false);
});

it('알림 목록을 받지 못했으면 저장하지 않고, 누르면 알리고 다시 받는다', async () => {
  fetchMock.mockImplementation(async () => fail());
  show(<CourtAlertButton court={court} />);
  await waitFor(() => expect(bell().disabled).toBe(false));
  fetchMock.mockImplementation(async () => ok());
  fireEvent.click(bell());
  await waitFor(() => expect(bell().getAttribute('aria-pressed')).toBe('true'));
  expect(m.showToast).toHaveBeenCalledWith(expect.stringContaining('불러오지 못했습니다'), 'error');
  expect(posts()).toEqual([]);
});

it.each([[true, false], [false, true]])('켜짐이 %s이면 %s로 저장해 달라고 보낸다', async (enabled, wanted) => {
  fetchMock.mockImplementation(async () => Response.json({ alerts: [{ ...row, enabled }] }));
  show(<CourtAlertButton court={court} />);
  await waitFor(() => expect(bell().disabled).toBe(false));
  fireEvent.click(bell());
  await waitFor(() => expect(posts()).toEqual([expect.objectContaining({ targetId: 'S1', enabled: wanted })]));
});

it('로그인하지 않았으면 바로 눌러 로그인 안내를 볼 수 있다', () => {
  m.user = null;
  show(<CourtAlertButton court={court} />);
  fireEvent.click(bell());
  expect(screen.getByText('로그인 안내')).toBeTruthy();
});

it.each([
  ['서버 오류', () => fetchMock.mockImplementation(async () => fail())],
  ['로그인 확인 실패', () => m.session.mockResolvedValue({ data: { session: null }, error: new Error('network') })],
])('내 알림을 받지 못하면 없다고 하지 않고 다시 시도하게 한다: %s', async (_, breakIt) => {
  breakIt();
  show(<AlertSettingsSection />);
  expect((await screen.findByRole('alert')).textContent).toContain('불러오지 못했습니다');
  expect(screen.queryByText('설정된 알림이 없습니다')).toBeNull();

  m.session.mockResolvedValue({ data: { session: {} }, error: null });
  fetchMock.mockImplementation(async () => ok());
  fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
  await screen.findByText('정릉테니스장');
  expect(screen.queryByRole('alert')).toBeNull();
});

const failWrites = (write: () => Promise<Response>) =>
  fetchMock.mockImplementation(async (_, init) => (init?.method ? write() : ok()));
const brokenWrites: [string, () => Promise<Response>][] = [
  ['오류 응답', async () => fail()],
  ['연결 끊김', async () => { throw new TypeError('network'); }],
];

it('알림을 저장하지 못하면 알려준다', async () => {
  failWrites(async () => fail());
  show(<CourtAlertButton court={court} />);
  await waitFor(() => expect(bell().getAttribute('aria-pressed')).toBe('true'));
  fireEvent.click(bell());
  await waitFor(() => expect(m.showToast).toHaveBeenCalledWith(expect.stringContaining('저장하지 못했습니다'), 'error'));
  expect(m.showToast).toHaveBeenCalledTimes(1);
});

it.each(brokenWrites)('알림을 삭제하지 못하면 알려준다: %s', async (_, write) => {
  failWrites(write);
  show(<AlertSettingsSection />);
  fireEvent.click(await screen.findByRole('button', { name: '정릉테니스장 알림 삭제' }));
  await waitFor(() => expect(m.showToast).toHaveBeenCalledWith(expect.stringContaining('삭제하지 못했습니다'), 'error'));
  expect(m.showToast).toHaveBeenCalledTimes(1);
});
