// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const gte = vi.fn();
const or = vi.fn();
const filters = vi.fn();
const order = vi.fn();
let applications: unknown = { data: [] };
const range = vi.fn(async (): Promise<unknown> => ({ data: [], count: 0, error: null }));
const getUser = vi.fn(async (): Promise<unknown> => ({ data: { user: null } }));
vi.mock('@/lib/rateLimit', () => ({ createRateLimiter: () => async () => ({ success: true, resetTime: 0 }) }));
vi.mock('@/lib/supabaseServer', () => {
  const query: Record<string, unknown> = {};
  query.select = () => query;
  query.order = (column: string, { ascending }: { ascending: boolean }) => { order(column, ascending); return query; };
  for (const m of ['eq', 'neq']) query[m] = (...args: unknown[]) => { filters(m, ...args); return query; };
  query.gte = (...args: unknown[]) => {
    gte(...args);
    return query;
  };
  query.or = (...args: unknown[]) => { or(...args); return query; };
  query.range = () => range();
  // 신청 목록 조회는 range 없이 바로 기다린다.
  query.then = (done: (v: unknown) => unknown) => Promise.resolve(applications).then(done);
  const client = { from: () => query, auth: { getUser: () => getUser() } };
  return { createServerSupabaseClient: async () => client, createAnonSupabaseClient: () => client };
});

afterEach(() => { vi.useRealTimers(); vi.clearAllMocks(); applications = { data: [] }; });

it('lists posts from today in KST, not UTC', async () => {
  vi.useFakeTimers({ now: new Date('2026-12-31T23:30:00Z'), toFake: ['Date'] }); // 2027-01-01 08:30 KST
  const { GET } = await import('./route');
  const res = await GET(new NextRequest('http://localhost/api/matching'));
  expect(res.status).toBe(200);
  expect(or).toHaveBeenCalledWith('play_date.gt.2027-01-01,and(play_date.eq.2027-01-01,play_time_start.gt."08:30")');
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

it.each([
  ['09:00', '11:00', '이미 지난 시간입니다.'],
  ['23:00', '01:00', '올바르지 않은 경기 유형입니다.'], // 시간은 통과하고 다음 검사에서 멈춘다
])('오늘 20:00에 올리는 %s~%s 글', async (play_time_start, play_time_end, error) => {
  vi.useFakeTimers({ now: new Date('2027-01-02T11:00:00Z'), toFake: ['Date'] });
  getUser.mockResolvedValueOnce({ data: { user: { id: 'me' } }, error: null });
  const { POST } = await import('./route');
  const res = await POST(new NextRequest('http://localhost/api/matching', {
    method: 'POST',
    body: JSON.stringify({ play_date: '2027-01-02', play_time_start, play_time_end, court_name: '코트', district: '중구', match_type: 'x', title: '한 게임' }),
  }));
  expect(res.status).toBe(400);
  expect(await res.json()).toEqual({ error });
});

it('날짜를 고른 목록은 그 날짜부터 보여준다', async () => {
  const { GET } = await import('./route');
  await GET(new NextRequest('http://localhost/api/matching?date=2027-02-01'));
  expect(gte).toHaveBeenCalledWith('play_date', '2027-02-01');
  expect(or).not.toHaveBeenCalled();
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

it.each(['completed', 'closed', 'cancelled'])('끝난 글(%s)은 지난 날짜까지 최근 경기부터 보여준다', async (status) => {
  const { GET } = await import('./route');
  await GET(new NextRequest(`http://localhost/api/matching?status=${status}`));
  expect(gte).not.toHaveBeenCalled();
  expect(or).not.toHaveBeenCalled();
  expect(order.mock.calls).toEqual([['play_date', false], ['play_time_start', false], ['id', true]]);
});

it.each(['open', 'all'])('%s 목록은 오늘부터 가까운 경기 순이다', async (status) => {
  const { GET } = await import('./route');
  await GET(new NextRequest(`http://localhost/api/matching?status=${status}`));
  expect(or).toHaveBeenCalledTimes(1);
  expect(order.mock.calls).toEqual([['play_date', true], ['play_time_start', true], ['id', true]]);
});

it('내 신청을 읽지 못하면 신청이 없는 것처럼 답하지 않는다', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  getUser.mockResolvedValueOnce({ data: { user: { id: 'me' } }, error: null });
  applications = { data: null, error: { message: 'connection lost' } };
  const { GET } = await import('./route');
  expect((await GET(new NextRequest('http://localhost/api/matching?my=true'))).status).toBe(500);
});

it.each([
  [{ name: 'AuthRetryableFetchError' }, 500],
  [{ name: 'AuthSessionMissingError', status: 400 }, 401],
])('내 매칭: 로그인 확인 오류 %j', async (error, status) => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  getUser.mockResolvedValueOnce({ data: { user: null }, error });
  const { GET } = await import('./route');
  expect((await GET(new NextRequest('http://localhost/api/matching?my=true'))).status).toBe(status);
});

it('달력에 없는 날짜로는 글을 올릴 수 없다', async () => {
  getUser.mockResolvedValueOnce({ data: { user: { id: 'me' } }, error: null });
  const { POST } = await import('./route');
  const res = await POST(new NextRequest('http://localhost/api/matching', {
    method: 'POST',
    body: JSON.stringify({ play_date: '202701-10-02', play_time_start: '10:00', court_name: '코트', district: '중구', match_type: 'x', title: '한 게임' }),
  }));
  expect(res.status).toBe(400);
  expect(await res.json()).toEqual({ error: '경기 날짜를 확인해주세요.' });
});
