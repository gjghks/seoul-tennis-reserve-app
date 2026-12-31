import { render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ alerts: [] as unknown[], push: { isSubscribed: false, permission: 'granted', isLoading: false, subscribe: vi.fn(), unsubscribe: vi.fn() } }));
vi.mock('@/lib/hooks/useAlertSettings', () => ({ useAlertSettings: () => ({ alerts: m.alerts, isLoading: false, removeAlert: vi.fn() }) }));
vi.mock('@/lib/hooks/usePushSubscription', () => ({ usePushSubscription: () => m.push }));
vi.mock('@/contexts/TennisDataContext', () => ({ useTennisData: () => ({ courts: [] }) }));
vi.mock('@/contexts/ThemeContext', () => ({ useTheme: () => ({ isNeoBrutalism: false }) }));
vi.mock('@/contexts/ToastContext', () => ({ useToast: () => ({ showToast: vi.fn() }) }));
vi.mock('@/lib/cn', () => ({ useThemeClass: () => (_: string, minimal: string) => minimal }));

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
