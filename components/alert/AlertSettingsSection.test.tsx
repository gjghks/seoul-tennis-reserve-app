import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ alerts: [] as unknown[], courts: [] as unknown[], push: { isSubscribed: false, permission: 'granted', isLoading: false, subscribe: vi.fn(), unsubscribe: vi.fn(), sendTest: vi.fn() }, showToast: vi.fn(), pwa: { platform: 'desktop', isInstalled: false, requestInstall: vi.fn() } }));
vi.mock('@/lib/hooks/useAlertSettings', () => ({ useAlertSettings: () => ({ alerts: m.alerts, isLoading: false, removeAlert: vi.fn() }) }));
vi.mock('@/lib/hooks/usePushSubscription', () => ({ usePushSubscription: () => m.push }));
vi.mock('@/contexts/TennisDataContext', () => ({ useTennisData: () => ({ courts: m.courts }) }));
vi.mock('@/contexts/ThemeContext', () => ({ useTheme: () => ({ isNeoBrutalism: false }) }));
vi.mock('@/contexts/ToastContext', () => ({ useToast: () => ({ showToast: m.showToast }) }));
vi.mock('@/lib/cn', () => ({ useThemeClass: () => (_: string, minimal: string) => minimal }));
vi.mock('@/contexts/PWAInstallContext', () => ({ usePWAInstall: () => m.pwa }));

import AlertSettingsSection from './AlertSettingsSection';

const alert = { id: '1', alert_type: 'favorite_available', target_id: 'S1', target_name: '코트', district_slug: 'jung-gu', place_name: '시설', enabled: true };

it.each([
  ['이 기기가 등록되지 않음', [alert], { isSubscribed: false, permission: 'granted' }, /이 기기로는 오지 않습니다/],
  ['알림을 지원하지 않는 브라우저', [alert], { isSubscribed: false, permission: 'unsupported' }, /홈 화면에 추가한 앱/],
  ['브라우저에서 차단함', [alert], { isSubscribed: false, permission: 'denied' }, /브라우저 설정에서/],
  ['등록된 기기', [alert], { isSubscribed: true, permission: 'granted' }, null],
  ['켠 알림이 없음', [], { isSubscribed: false, permission: 'prompt' }, null],
])('알림을 받을 수 없으면 알려 준다: %s', (_, alerts, push, message) => {
  m.alerts = alerts;
  Object.assign(m.push, push);
  render(<AlertSettingsSection />);
  if (message) expect(screen.getByRole('status').textContent).toMatch(message);
  else expect(screen.queryByRole('status')).toBeNull();
});

it('시험 알림 버튼은 이 기기의 알림이 켜져 있을 때만 보인다', () => {
  m.alerts = [];
  Object.assign(m.push, { isSubscribed: false, permission: 'granted' });
  const { unmount } = render(<AlertSettingsSection />);
  expect(screen.queryByRole('button', { name: '시험 알림' })).toBeNull();
  unmount();
  Object.assign(m.push, { isSubscribed: true, permission: 'denied' });
  render(<AlertSettingsSection />);
  expect(screen.queryByRole('button', { name: '시험 알림' })).toBeNull();
});

it.each([
  ['sent', /보냈습니다/, 'success'],
  ['gone', /해제했다가 다시 활성화/, 'error'],
  ['limited', /잠시 후/, 'error'],
  ['failed', /보내지 못했습니다/, 'error'],
])('시험 알림 결과를 알려 준다: %s', async (result, message, type) => {
  Object.assign(m.push, { isSubscribed: true, permission: 'granted' });
  let finish = (_: string) => {};
  m.push.sendTest.mockReset().mockReturnValue(new Promise((resolve) => { finish = resolve; }));
  m.showToast.mockReset();
  render(<AlertSettingsSection />);
  const button = screen.getByRole<HTMLButtonElement>('button', { name: '시험 알림' });
  fireEvent.click(button);
  await waitFor(() => expect(button.disabled).toBe(true));
  fireEvent.click(button);
  expect(m.push.sendTest).toHaveBeenCalledTimes(1);
  finish(result);
  await waitFor(() => expect(m.showToast).toHaveBeenCalledWith(expect.stringMatching(message), type));
  expect(button.disabled).toBe(false);
});

it('아이폰 브라우저에서는 켠 알림이 없어도 설치 방법을 안내한다', () => {
  m.alerts = [];
  Object.assign(m.push, { isSubscribed: false, permission: 'unsupported' });
  m.pwa.platform = 'ios';
  const { unmount } = render(<AlertSettingsSection />);
  expect(screen.getByRole('status').textContent).toMatch(/홈 화면에 추가한 앱/);
  fireEvent.click(screen.getByRole('button', { name: '설치 방법 보기' }));
  expect(m.pwa.requestInstall).toHaveBeenCalledTimes(1);
  unmount();
  m.pwa.isInstalled = true;
  render(<AlertSettingsSection />);
  expect(screen.queryByRole('button', { name: '설치 방법 보기' })).toBeNull();
});

const saved = { ...alert, target_id: 'OLD', district_slug: 'jongno-gu', place_name: '삼청테니스장' };
const open = (SVCNM: string) => ({ SVCID: 'NEW', SVCNM, AREANM: '종로구', PLACENM: '삼청테니스장', SVCSTATNM: '접수중', RCPTBGNDT: '2027-01-01 00:00:00' });
it.each([
  ['다음 회차', '테니스장1(평일)-2026년 삼청', '테니스장1(평일)-2027년 삼청', '테니스장1(평일)-2027년 삼청', false],
  ['같은 시설의 다른 예약', '삼청테니스장 코트이용(야간)', '삼청테니스장 코트이용(평일)', '삼청테니스장 코트이용(야간)', true],
])('알림에서 열리는 예약의 이름을 보여주고, 다른 예약이면 그렇다고 적는다: %s', (_, name, current, shown, other) => {
  m.alerts = [{ ...saved, target_name: name }];
  m.courts = [open(current)];
  render(<AlertSettingsSection />);
  const link = screen.getByRole('link');
  expect(link.getAttribute('href')).toBe('/jongno-gu/NEW');
  expect(link.textContent).toContain(shown);
  expect(link.textContent?.includes('같은 시설의 다른 예약')).toBe(other);
  expect(screen.getByRole('button', { name: `${shown} 알림 삭제` })).toBeTruthy();
});
