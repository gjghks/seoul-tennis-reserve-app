import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import type { SeoulService } from '@/lib/seoulApi';
import CourtAlertButton from './CourtAlertButton';

let alerts: unknown[] = [];
const showToast = vi.fn();
const subscribe = vi.fn(async () => true);
let push = { isSubscribed: true, permission: 'granted', subscribe };
let pwa = { platform: 'desktop', isInstalled: false };
const requestInstall = vi.fn();
vi.mock('swr', () => ({ default: () => ({ data: alerts, isLoading: false, mutate: vi.fn() }) }));
vi.mock('@/lib/supabase', () => ({ supabase: {} }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' }, loading: false }) }));
vi.mock('@/contexts/ToastContext', () => ({ useToast: () => ({ showToast }) }));
vi.mock('@/lib/cn', () => ({ useThemeClass: () => (_n: string, m: string) => m }));
vi.mock('@/lib/hooks/usePushSubscription', () => ({ usePushSubscription: () => push }));
vi.mock('@/contexts/PWAInstallContext', () => ({ usePWAInstall: () => ({ ...pwa, requestInstall }) }));
vi.mock('@/components/auth/LoginPrompt', () => ({ default: () => null }));

const court = { SVCID: 'JAN', SVCNM: '1월 정릉테니스장 A코트', AREANM: '성북구', PLACENM: '정릉테니스장' } as SeoulService;
const row = (target_id: string, target_name: string, enabled = true) =>
  ({ id: target_id, alert_type: 'favorite_available', target_id, target_name, district_slug: 'seongbuk-gu', place_name: '정릉테니스장', enabled });
const fetchMock = vi.fn();
const sent = () => fetchMock.mock.calls.map(([, init]) => JSON.parse(init.body));
beforeEach(() => {
  subscribe.mockClear();
  showToast.mockClear();
  requestInstall.mockClear();
  push = { isSubscribed: true, permission: 'granted', subscribe };
  fetchMock.mockReset().mockResolvedValue({ ok: true });
  vi.stubGlobal('fetch', fetchMock);
});

it('stores the facility so the alert can follow the next round', async () => {
  alerts = [];
  render(<CourtAlertButton court={court} districtSlug="seongbuk-gu" />);
  fireEvent.click(screen.getByRole('button', { name: '접수 시작 알림 받기' }));
  await waitFor(() => expect(sent()).toEqual([expect.objectContaining({ targetId: 'JAN', placeName: '정릉테니스장', districtSlug: 'seongbuk-gu' })]));
});

it('shows alerts from earlier rounds as on and turns all of them off', async () => {
  alerts = [row('NOV', '11월 정릉테니스장 A코트'), row('DEC', '12월 정릉테니스장 A코트'), row('X', '12월 정릉테니스장 B코트')];
  render(<CourtAlertButton court={court} districtSlug="seongbuk-gu" />);
  fireEvent.click(screen.getByRole('button', { name: '접수 알림 해제' }));
  await waitFor(() => expect(sent().map((b) => b.targetId)).toEqual(['NOV', 'DEC']));
});

it.each(['granted', 'denied', 'unsupported'])('turns an alert off without touching push on this device (permission %s)', async (permission) => {
  push = { isSubscribed: false, permission, subscribe };
  alerts = [row('JAN', court.SVCNM)];
  render(<CourtAlertButton court={court} districtSlug="seongbuk-gu" />);
  fireEvent.click(screen.getByRole('button', { name: '접수 알림 해제' }));
  await waitFor(() => expect(sent().map((b) => b.targetId)).toEqual(['JAN']));
  expect(subscribe).not.toHaveBeenCalled();
});

it('registers this device before turning an alert on', async () => {
  push = { isSubscribed: false, permission: 'granted', subscribe };
  alerts = [];
  render(<CourtAlertButton court={court} districtSlug="seongbuk-gu" />);
  fireEvent.click(screen.getByRole('button', { name: '접수 시작 알림 받기' }));
  await waitFor(() => expect(sent()).toHaveLength(1));
  expect(subscribe).toHaveBeenCalledTimes(1);
});

it.each([
  ['아이폰 브라우저', { platform: 'ios', isInstalled: false }, true],
  ['아이폰 홈 화면 앱', { platform: 'ios', isInstalled: true }, false],
  ['안드로이드', { platform: 'android', isInstalled: false }, false],
])('알림을 지원하지 않으면 아이폰에만 설치 방법을 보여 준다: %s', (_, device, guided) => {
  pwa = device;
  push = { isSubscribed: false, permission: 'unsupported', subscribe };
  alerts = [];
  render(<CourtAlertButton court={court} districtSlug="seongbuk-gu" />);
  fireEvent.click(screen.getByRole('button', { name: '접수 시작 알림 받기' }));
  if (guided) expect(requestInstall).toHaveBeenCalledWith(expect.stringContaining('홈 화면에 추가한 앱'));
  else expect(showToast).toHaveBeenCalledWith('이 브라우저는 알림을 지원하지 않습니다', 'error');
  expect(requestInstall).toHaveBeenCalledTimes(guided ? 1 : 0);
  expect(sent()).toEqual([]);
});

it.each([
  ['granted', '알림 설정에 실패했습니다. 잠시 후 다시 시도해주세요'],
  ['default', '알림 권한을 허용해주세요'],
])('이 기기를 등록하지 못하면 이유에 맞게 알린다: 권한 %s', async (permission, message) => {
  vi.stubGlobal('Notification', { permission });
  push = { isSubscribed: false, permission: 'default', subscribe };
  subscribe.mockResolvedValueOnce(false);
  alerts = [];
  render(<CourtAlertButton court={court} districtSlug="seongbuk-gu" />);
  fireEvent.click(screen.getByRole('button', { name: '접수 시작 알림 받기' }));
  await waitFor(() => expect(showToast).toHaveBeenCalledWith(message, 'error'));
  expect(sent()).toEqual([]);
});
