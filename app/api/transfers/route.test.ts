// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

let interests: unknown = { data: [], error: null };
const or = vi.fn();
let session: unknown = { data: { user: { id: 'me' } }, error: null };
vi.mock('@/lib/rateLimit', () => ({ createRateLimiter: () => async () => ({ success: true, resetTime: 0 }) }));
vi.mock('@/lib/supabaseServer', () => {
  const query: Record<string, unknown> = { insert: () => { throw new Error('must not save'); } };
  for (const m of ['select', 'order', 'eq']) query[m] = () => query;
  query.or = (filter: string) => { or(filter); return query; };
  query.range = async () => ({ data: null, count: null, error: { code: 'PGRST103', message: 'Requested range not satisfiable' } });
  // 관심 표시 목록 조회는 range 없이 바로 기다린다.
  query.then = (resolve: (v: unknown) => void) => resolve(interests);
  return { createServerSupabaseClient: async () => ({ from: () => query, auth: { getUser: async () => session } }) };
});

import { GET, POST } from './route';

afterEach(() => {
  vi.useRealTimers();
  or.mockClear();
  interests = { data: [], error: null };
  session = { data: { user: { id: 'me' } }, error: null };
});

it.each(['', '&my=true'])('answers a page beyond the end with an empty list, not an error (%s)', async (extra) => {
  const res = await GET(new NextRequest(`http://localhost/api/transfers?offset=20${extra}`));
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ transfers: [], total: 0 });
});

it.each([[undefined], [null], [''], ['  ']])('refuses a new transfer without a contact (%j)', async (contact_info) => {
  const res = await POST(new NextRequest('http://localhost/api/transfers', {
    method: 'POST',
    body: JSON.stringify({ title: '양도합니다', court_name: '코트', district: '중구', play_date: '2999-01-01', play_time_start: '10:00', contact_type: 'kakao', contact_info }),
  }));
  expect(res.status).toBe(400);
  expect(await res.json()).toEqual({ error: '연락처를 입력해주세요.' });
});

it('refuses a new transfer that ends before it starts', async () => {
  const res = await POST(new NextRequest('http://localhost/api/transfers', {
    method: 'POST',
    body: JSON.stringify({ title: '양도합니다', court_name: '코트', district: '중구', play_date: '2999-01-01', play_time_start: '14:00', play_time_end: '11:00', contact_info: 'id' }),
  }));
  expect(res.status).toBe(400);
  expect(await res.json()).toEqual({ error: '종료 시간을 시작 시간 뒤로 골라주세요.' });
});

it.each([
  [{ original_price: 10000, asking_price: 15000 }, '양도가는 원가보다 비쌀 수 없습니다.'],
  [{ asking_price: 15000 }, '원가를 입력해주세요.'],
  [{ original_price: 10000, asking_price: '15000' }, '가격을 0원 이상의 숫자로 입력해주세요.'],
])('refuses a price above the original (%j)', async (price, error) => {
  const res = await POST(new NextRequest('http://localhost/api/transfers', {
    method: 'POST',
    body: JSON.stringify({ title: '양도합니다', court_name: '코트', district: '중구', play_date: '2999-01-01', play_time_start: '10:00', contact_type: 'kakao', contact_info: 'id', ...price }),
  }));
  expect(res.status).toBe(400);
  expect(await res.json()).toEqual({ error });
});

it('내 관심 표시를 읽지 못하면 관심이 없는 것처럼 답하지 않는다', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  interests = { data: null, error: { message: 'connection lost' } };
  expect((await GET(new NextRequest('http://localhost/api/transfers?my=true'))).status).toBe(500);
});

it.each([
  [{ name: 'AuthRetryableFetchError' }, 500],
  [{ name: 'AuthSessionMissingError', status: 400 }, 401],
])('내 양도: 로그인 확인 오류 %j', async (error, status) => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  session = { data: { user: null }, error };
  expect((await GET(new NextRequest('http://localhost/api/transfers?my=true'))).status).toBe(status);
});

it.each([
  ['2027-01-02', '09:00', '이미 지난 시간입니다.'],
  ['2027-01-02', '23:00', '연락처를 입력해주세요.'], // 시간은 통과하고 다음 검사에서 멈춘다
])('오늘 20:00에 올리는 %s %s 양도', async (play_date, play_time_start, error) => {
  vi.useFakeTimers({ now: new Date('2027-01-02T11:00:00Z'), toFake: ['Date'] });
  const res = await POST(new NextRequest('http://localhost/api/transfers', {
    method: 'POST',
    body: JSON.stringify({ title: '양도합니다', court_name: '코트', district: '중구', play_date, play_time_start, is_free: true }),
  }));
  expect(res.status).toBe(400);
  expect(await res.json()).toEqual({ error });
});

it('달력에 없는 날짜로는 글을 올릴 수 없다', async () => {
  const res = await POST(new NextRequest('http://localhost/api/transfers', {
    method: 'POST',
    body: JSON.stringify({ title: '양도합니다', court_name: '코트', district: '중구', play_date: '202701-10-02', play_time_start: '10:00' }),
  }));
  expect(res.status).toBe(400);
  expect(await res.json()).toEqual({ error: '경기 날짜를 확인해주세요.' });
});

it.each([
  ['', true],
  ['?status=available', true],
  ['?status=x', true],
  ['?status=completed', false],
  ['?status=expired', false],
  ['?my=true', false],
])('이미 시작한 경기는 양도 가능 목록에서만 뺀다 (%s)', async (query, hidden) => {
  vi.useFakeTimers({ now: new Date('2027-01-02T23:30:00Z'), toFake: ['Date'] }); // 1월 3일 08:30 KST
  await GET(new NextRequest(`http://localhost/api/transfers${query}`));
  expect(or.mock.calls).toEqual(hidden ? [['play_date.gt.2027-01-03,and(play_date.eq.2027-01-03,play_time_start.gt."08:30")']] : []);
});
