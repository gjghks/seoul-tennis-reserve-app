import { act, renderHook } from '@testing-library/react';
import type { User } from '@supabase/supabase-js';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { GameRecord } from '@/lib/constants/tennis';
import useRecordForm from './useRecordForm';

const originalTz = process.env.TZ;
beforeAll(() => {
  process.env.TZ = 'Asia/Seoul';
});
afterAll(() => {
  if (originalTz === undefined) delete process.env.TZ;
  else process.env.TZ = originalTz;
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const baseArgs = {
  user: { id: 'u1' } as User,
  showToast: vi.fn(),
  prefillCourtName: null,
  prefillDistrict: null,
};

const record = {
  id: 'r1',
  played_at: '2026-12-30T10:00:00+00:00', // 19:00 KST
  court_name: '테스트 코트',
  match_type: 'singles',
  match_format: '6game_1set',
  location_type: 'custom',
  score: { sets: [{ my: 6, opp: 3 }] },
  result: 'win',
} as GameRecord;

describe('useRecordForm match time (Asia/Seoul)', () => {
  it('runs in KST', () => {
    expect(new Date().getTimezoneOffset()).toBe(-540);
  });

  it('shows the stored time in local time when editing', () => {
    const { result } = renderHook(() =>
      useRecordForm({ ...baseArgs, mode: 'edit', initialData: record })
    );
    expect(result.current.state.playedAt).toBe('2026-12-30T19:00');
  });

  it('keeps the match time unchanged when saving without touching it', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ record }) });
    vi.stubGlobal('fetch', fetchMock);
    const { result } = renderHook(() =>
      useRecordForm({ ...baseArgs, mode: 'edit', initialData: record })
    );
    await act(() => result.current.submit(async () => []));
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).played_at).toBe('2026-12-30T10:00:00.000Z');
  });

  it('defaults a new record to the current local time, across the date line', () => {
    vi.useFakeTimers({ now: new Date('2026-12-31T23:05:00Z') }); // 2027-01-01 08:05 KST
    const { result } = renderHook(() => useRecordForm({ ...baseArgs, mode: 'create' }));
    expect(result.current.state.playedAt).toBe('2027-01-01T08:05');
  });
});

it('저장한 뒤에는 화면이 바뀔 때까지 버튼을 막고, 실패하면 다시 누를 수 있다', async () => {
  const fetchMock = vi.fn().mockResolvedValueOnce({ ok: false, json: async () => ({ error: '실패' }) }).mockResolvedValue({ ok: true, json: async () => ({ record }) });
  vi.stubGlobal('fetch', fetchMock);
  const { result } = renderHook(() => useRecordForm({ ...baseArgs, mode: 'edit', initialData: record }));
  await act(() => result.current.submit(async () => []));
  expect(result.current).toMatchObject({ isSubmitting: false, error: '실패' });
  await act(() => result.current.submit(async () => []));
  expect(result.current).toMatchObject({ isSubmitting: true, error: null });
});
