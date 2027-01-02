import { act, renderHook } from '@testing-library/react';
import type { User } from '@supabase/supabase-js';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { GameRecord } from '@/lib/constants/tennis';
import { EDITS_LOST_MESSAGE } from '@/lib/hooks/useCreateRequest';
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

it('답을 받지 못한 기록을 다시 저장하면 같은 번호를 보내고, 고칠 때는 번호를 보내지 않는다', async () => {
  const fetchMock = vi.fn().mockRejectedValueOnce(new TypeError('Failed to fetch')).mockImplementation(async () => Response.json({ record }));
  vi.stubGlobal('fetch', fetchMock);
  const create = renderHook(() => useRecordForm({ ...baseArgs, mode: 'create', prefillCourtName: '코트' })).result;
  act(() => create.current.setScore({ sets: [{ my: 6, opp: 3 }] }));
  await act(() => create.current.submit(async () => []));
  expect(create.current.error).toBe('네트워크 연결을 확인한 뒤 다시 시도해주세요.');
  await act(() => create.current.submit(async () => []));
  const edit = renderHook(() => useRecordForm({ ...baseArgs, mode: 'edit', initialData: record })).result;
  await act(() => edit.current.submit(async () => []));
  const ids = fetchMock.mock.calls.map(([, init]) => JSON.parse(init.body).request_id);
  expect(ids[0]).toMatch(/^[0-9a-f-]{36}$/);
  expect(ids).toEqual([ids[0], ids[0], undefined]);
});

it('앞서 보낸 기록이 이미 저장된 뒤에 고친 내용은 반영되지 않았다고 알리고 저장된 기록을 연다', async () => {
  const fetchMock = vi.fn().mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValue(Response.json({ record, repeated: true }, { status: 201 }));
  vi.stubGlobal('fetch', fetchMock);
  const showToast = vi.fn();
  const onSuccess = vi.fn();
  const { result } = renderHook(() => useRecordForm({ ...baseArgs, showToast, onSuccess, mode: 'create', prefillCourtName: '코트' }));
  act(() => result.current.setScore({ sets: [{ my: 6, opp: 3 }] }));
  await act(() => result.current.submit(async () => []));
  act(() => result.current.setScore({ sets: [{ my: 6, opp: 4 }] }));
  await act(() => result.current.submit(async () => []));
  expect(showToast.mock.calls).toEqual([[EDITS_LOST_MESSAGE, 'info']]);
  expect(onSuccess).toHaveBeenCalledWith(record);
});

it('기권을 고른 경기는 점수를 고쳐도 기권으로 남고, 나머지는 점수로 결과를 정한다', () => {
  const { result } = renderHook(() => useRecordForm({ ...baseArgs, mode: 'edit', initialData: { ...record, result: 'retired' } }));
  act(() => result.current.setScore({ sets: [{ my: 4, opp: 2 }] }));
  expect(result.current.state).toMatchObject({ result: 'retired', isAutoInferred: false, score: { sets: [{ my: 4, opp: 2 }] } });
  act(() => result.current.setResult('loss'));
  act(() => result.current.setScore({ sets: [{ my: 6, opp: 2 }] }));
  expect(result.current.state).toMatchObject({ result: 'win', isAutoInferred: true });
});
