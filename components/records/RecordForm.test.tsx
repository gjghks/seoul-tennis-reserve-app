import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import type { GameRecord } from '@/lib/constants/tennis';

const user = vi.hoisted(() => ({ id: 'me' }));
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams() }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user }) }));
vi.mock('@/contexts/ToastContext', () => ({ useToast: () => ({ showToast: vi.fn() }) }));
vi.mock('@/contexts/TennisDataContext', () => ({ useTennisData: () => ({ courts: [] }) }));
vi.mock('@/lib/supabase', () => ({ supabase: {} }));
vi.mock('@/lib/cn', () => ({ useThemeClass: () => (_: string, min: string) => min, cn: (...c: unknown[]) => c.filter(Boolean).join(' ') }));
vi.mock('next/image', () => ({ default: () => null }));

import RecordForm from './RecordForm';

const record = {
  id: 'r1', played_at: '2026-12-30T10:00:00+00:00', court_name: '코트', match_type: 'singles', match_format: '6game_1set', location_type: 'custom',
  score: { sets: [{ my: 6, opp: 3 }] }, result: 'win', images: ['https://example.com/1.webp'],
} as GameRecord;

it('저장하는 동안에는 내용과 사진을 바꿀 수 없고, 실패하면 다시 바꿀 수 있다', async () => {
  let finish = (_: Response) => {};
  const fetchMock = vi.fn(() => new Promise<Response>((resolve) => { finish = resolve; }));
  vi.stubGlobal('fetch', fetchMock);
  render(<RecordForm mode="edit" initialData={record} />);
  const controls = () => [screen.getByLabelText('나'), screen.getByLabelText('경기 사진 파일 선택'), screen.getByRole('button', { name: '경기 사진 1 삭제' })];
  for (const control of controls()) expect(control).toBeEnabled();
  fireEvent.click(screen.getByRole('button', { name: '수정 완료' }));
  await waitFor(() => expect(fetchMock).toHaveBeenCalled());
  for (const control of controls()) expect(control).toBeDisabled();
  await act(async () => finish(Response.json({ error: '실패' }, { status: 500 })));
  for (const control of controls()) expect(control).toBeEnabled();
  vi.unstubAllGlobals();
});

it('날짜를 숫자로 이어 적어도 연도가 네 자리를 넘지 않는다', () => {
  render(<RecordForm mode="edit" initialData={record} />);
  expect(screen.getByLabelText(/날짜/)).toHaveAttribute('max', '9999-12-31T23:59');
});
