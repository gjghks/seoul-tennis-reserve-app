// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const from = vi.fn();
const rpc = vi.fn();
const insert = vi.fn();
vi.mock('@/lib/rateLimit', () => ({ createRateLimiter: () => async () => ({ success: true, resetTime: 0 }) }));
vi.mock('@/lib/supabaseServer', () => ({
  createServerSupabaseClient: async () => ({ from, rpc, auth: { getUser: async () => ({ data: { user: { id: 'me' } }, error: null }) } }),
}));

import { GET, POST } from './route';

beforeEach(() => {
  vi.clearAllMocks();
  insert.mockReturnValue({ select: () => ({ single: async () => ({ data: { id: 'r1' }, error: null }) }) });
  from.mockReturnValue({ insert });
});

it('only saves the record and leaves the ladder rating to the database', async () => {
  const res = await POST(
    new NextRequest('http://localhost/api/records', {
      method: 'POST',
      body: JSON.stringify({
        played_at: '2027-01-01T10:00:00+09:00', court_name: 'c', match_type: 'singles', match_format: '6game_1set',
        score: { sets: [{ my: 6, opp: 3 }] }, result: 'win', ladder_rated: true,
      }),
    })
  );
  expect(res.status).toBe(201);
  expect(await res.json()).toEqual({ record: { id: 'r1' } });
  expect(from.mock.calls).toEqual([['game_records']]);
  expect(insert.mock.calls[0][0][0]).not.toHaveProperty('ladder_rated');
  expect(rpc).not.toHaveBeenCalled();
});

it.each([
  ['PGRST103', 200, { records: [], total: 0 }],
  ['08006', 500, { error: '기록을 불러오는데 실패했습니다.' }],
])('목록 조회 오류 %s', async (code, status, body) => {
  const query: Record<string, unknown> = {};
  for (const m of ['select', 'eq', 'order']) query[m] = () => query;
  query.range = async () => ({ data: null, count: null, error: { code, message: 'x' } });
  from.mockReturnValue(query);
  const res = await GET(new NextRequest('http://localhost/api/records?offset=40'));
  expect(res.status).toBe(status);
  expect(await res.json()).toEqual(body);
});

it.each([[0, 400], [1, 201], [600, 201], [601, 400]])('경기 시간 %s분', async (duration_minutes, status) => {
  const res = await POST(new NextRequest('http://localhost/api/records', {
    method: 'POST',
    body: JSON.stringify({
      played_at: '2027-01-01T10:00:00+09:00', court_name: 'c', match_type: 'singles', match_format: '6game_1set',
      score: { sets: [{ my: 6, opp: 3 }] }, result: 'win', duration_minutes,
    }),
  }));
  expect(res.status).toBe(status);
  if (status === 400) expect(await res.json()).toEqual({ error: '경기 시간은 1~600분 사이여야 합니다.' });
});

it('시작 시간이 같은 기록도 쪽마다 순서가 같게 id까지 정렬한다', async () => {
  const order = vi.fn();
  const query: Record<string, unknown> = {};
  for (const m of ['select', 'eq']) query[m] = () => query;
  query.order = (...args: unknown[]) => { order(...args); return query; };
  query.range = async () => ({ data: [], count: 0, error: null });
  from.mockReturnValue(query);
  await GET(new NextRequest('http://localhost/api/records'));
  expect(order.mock.calls).toEqual([['played_at', { ascending: false }], ['id', { ascending: false }]]);
});
