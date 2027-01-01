// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const gte = vi.fn();
const filters = vi.fn();
const range = vi.fn(async (): Promise<unknown> => ({ data: [], count: 0, error: null }));
const getUser = vi.fn(async (): Promise<unknown> => ({ data: { user: null } }));
vi.mock('@/lib/rateLimit', () => ({ createRateLimiter: () => async () => ({ success: true, resetTime: 0 }) }));
vi.mock('@/lib/supabaseServer', () => {
  const query: Record<string, unknown> = {};
  for (const m of ['select', 'order']) query[m] = () => query;
  for (const m of ['eq', 'neq']) query[m] = (...args: unknown[]) => { filters(m, ...args); return query; };
  query.gte = (...args: unknown[]) => {
    gte(...args);
    return query;
  };
  query.range = () => range();
  // 신청 목록 조회는 range 없이 바로 기다린다.
  query.then = (done: (v: unknown) => unknown) => Promise.resolve({ data: [] }).then(done);
  const client = { from: () => query, auth: { getUser: () => getUser() } };
  return { createServerSupabaseClient: async () => client, createAnonSupabaseClient: () => client };
});

afterEach(() => { vi.useRealTimers(); filters.mockClear(); });

it('lists posts from today in KST, not UTC', async () => {
  vi.useFakeTimers({ now: new Date('2026-12-31T23:30:00Z'), toFake: ['Date'] }); // 2027-01-01 08:30 KST
  const { GET } = await import('./route');
  const res = await GET(new NextRequest('http://localhost/api/matching'));
  expect(res.status).toBe(200);
  expect(gte).toHaveBeenCalledWith('play_date', '2027-01-01');
});

it('refuses a new post for a day that has already passed in KST', async () => {
  vi.useFakeTimers({ now: new Date('2026-12-31T15:30:00Z'), toFake: ['Date'] }); // 2027-01-01 00:30 KST
  getUser.mockResolvedValueOnce({ data: { user: { id: 'me' } }, error: null });
  const { POST } = await import('./route');
  const res = await POST(new NextRequest('http://localhost/api/matching', {
    method: 'POST',
    body: JSON.stringify({ play_date: '2026-12-31', play_time_start: '10:00', court_name: '코트', district: '중구', match_type: 'singles', title: '한 게임' }),
  }));
  expect(res.status).toBe(400);
  expect(await res.json()).toEqual({ error: '지난 날짜로는 글을 올릴 수 없습니다.' });
});

it('refuses a new post that ends before it starts', async () => {
  getUser.mockResolvedValueOnce({ data: { user: { id: 'me' } }, error: null });
  const { POST } = await import('./route');
  const res = await POST(new NextRequest('http://localhost/api/matching', {
    method: 'POST',
    body: JSON.stringify({ play_date: '2999-01-01', play_time_start: '14:00:00', play_time_end: '11:00:00', court_name: '코트', district: '중구', match_type: 'singles', title: '한 게임' }),
  }));
  expect(res.status).toBe(400);
  expect(await res.json()).toEqual({ error: '종료 시간을 시작 시간 뒤로 골라주세요.' });
});

it.each([
  ['', ['eq', 'status', 'open']],
  ['?status=closed', ['eq', 'status', 'closed']],
  ['?status=all', ['neq', 'status', 'cancelled']],
])('목록 %s의 상태 조건', async (query, expected) => {
  const { GET } = await import('./route');
  await GET(new NextRequest(`http://localhost/api/matching${query}`));
  expect(filters.mock.calls.filter(([, column]) => column === 'status')).toEqual([expected]);
});

it.each(['?offset=50', '?my=true&offset=50'])('없어진 쪽(%s)은 오류가 아니라 빈 목록이다', async (query) => {
  getUser.mockResolvedValueOnce({ data: { user: { id: 'me' } } });
  range.mockResolvedValueOnce({ data: null, count: null, error: { code: 'PGRST103', message: 'Requested range not satisfiable' } });
  const { GET } = await import('./route');
  const res = await GET(new NextRequest(`http://localhost/api/matching${query}`));
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ posts: [], total: 0 });
});
