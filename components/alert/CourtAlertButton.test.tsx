import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import type { SeoulService } from '@/lib/seoulApi';
import CourtAlertButton from './CourtAlertButton';

let alerts: unknown[] = [];
const showToast = vi.fn();
vi.mock('swr', () => ({ default: () => ({ data: alerts, isLoading: false, mutate: vi.fn() }) }));
vi.mock('@/lib/supabase', () => ({ supabase: {} }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' }, loading: false }) }));
vi.mock('@/contexts/ToastContext', () => ({ useToast: () => ({ showToast }) }));
vi.mock('@/lib/cn', () => ({ useThemeClass: () => (_n: string, m: string) => m }));
vi.mock('@/lib/hooks/usePushSubscription', () => ({ usePushSubscription: () => ({ isSubscribed: true, permission: 'granted', subscribe: vi.fn() }) }));
vi.mock('@/components/auth/LoginPrompt', () => ({ default: () => null }));

const court = { SVCID: 'JAN', SVCNM: '1월 정릉테니스장 A코트', AREANM: '성북구', PLACENM: '정릉테니스장' } as SeoulService;
const row = (target_id: string, target_name: string, enabled = true) =>
  ({ id: target_id, alert_type: 'favorite_available', target_id, target_name, district_slug: 'seongbuk-gu', place_name: '정릉테니스장', enabled });
const fetchMock = vi.fn();
const sent = () => fetchMock.mock.calls.map(([, init]) => JSON.parse(init.body));
beforeEach(() => {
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
