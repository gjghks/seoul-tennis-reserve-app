import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  user: null as { id: string } | null, needed: false, sync: vi.fn(), forget: vi.fn(), showToast: vi.fn(),
  push: { isSubscribed: false, permission: 'granted', isLoading: false, subscribe: vi.fn() },
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: m.user }) }));
vi.mock('@/contexts/ToastContext', () => ({ useToast: () => ({ showToast: m.showToast }) }));
vi.mock('@/lib/cn', () => ({ useThemeClass: () => (_: string, minimal: string) => minimal }));
vi.mock('@/lib/hooks/usePushSubscription', () => ({ usePushSubscription: () => m.push }));
vi.mock('@/lib/pushSubscriptionSync', () => ({ syncPushSubscription: m.sync, needsPushResume: () => m.needed, forgetPushResume: m.forget }));
import PushResume from './PushResume';

const show = async () => { const view = render(<PushResume />); await act(async () => {}); return view; };
const button = () => screen.queryByRole('button', { name: '다시 켜기' });

beforeEach(() => {
  vi.clearAllMocks();
  m.user = { id: 'u1' }; m.needed = true; m.sync.mockResolvedValue(undefined);
  Object.assign(m.push, { isSubscribed: false, permission: 'granted' });
});

it('로그인하면 등록을 맞추고, 자동으로 켜지 못했을 때만 안내한다', async () => {
  const { unmount } = await show();
  expect(m.sync).toHaveBeenCalledWith('u1');
  expect(button()).not.toBeNull();
  unmount();
  m.needed = false;
  await show();
  expect(button()).toBeNull();
});

it.each([['차단함', { permission: 'denied' }], ['지원 안 함', { permission: 'unsupported' }], ['이미 켜짐', { isSubscribed: true }]])('눌러도 소용없으면 안내하지 않는다: %s', async (_, push) => {
  Object.assign(m.push, push);
  await show();
  expect(button()).toBeNull();
});

it('로그인하지 않았으면 아무것도 하지 않는다', async () => {
  m.user = null;
  await show();
  expect(m.sync).not.toHaveBeenCalled();
  expect(button()).toBeNull();
});

it('다시 켜기를 누르면 켜고 사라진다. 실패하면 남는다', async () => {
  m.push.subscribe.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
  await show();
  fireEvent.click(button()!);
  await waitFor(() => expect(m.showToast).toHaveBeenCalledWith(expect.stringContaining('실패'), 'error'));
  expect(button()).not.toBeNull();
  fireEvent.click(button()!);
  await waitFor(() => expect(button()).toBeNull());
  expect(m.showToast).toHaveBeenLastCalledWith(expect.stringContaining('활성화'), 'success');
});

it('닫으면 다음 로그인에도 다시 묻지 않는다', async () => {
  await show();
  fireEvent.click(screen.getByRole('button', { name: '닫기' }));
  expect(m.forget).toHaveBeenCalledWith('u1');
  expect(button()).toBeNull();
});
