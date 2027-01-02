// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

let dbError: { message: string } | null = null;
let application: { id: string; status: string } | null = null;
vi.mock('@/lib/rateLimit', () => ({ createRateLimiter: () => async () => ({ success: true, resetTime: 0 }) }));
vi.mock('@/lib/postContacts', () => ({ parseContact: () => ({ action: 'keep' }), writeContact: async () => {}, readContact: async () => null }));
vi.mock('@/lib/supabaseServer', () => {
  const query: Record<string, unknown> = {};
  for (const m of ['select', 'eq', 'in', 'update']) query[m] = () => query;
  query.single = async () => ({ data: dbError ? null : { id: 'post-1' }, error: dbError });
  query.maybeSingle = async () => ({ data: application, error: null });
  return { createServerSupabaseClient: async () => ({ from: () => query, auth: { getUser: async () => ({ data: { user: { id: 'me' } }, error: null }) } }) };
});

import { GET, PUT } from './route';

const put = (extra: object) =>
  PUT(
    new NextRequest('http://localhost/api/matching/post-1', {
      method: 'PUT',
      body: JSON.stringify({ play_date: '2999-01-10', play_time_start: '10:00', court_name: 'c', district: 'd', match_type: 'singles', title: '제목', max_participants: 1, ...extra }),
    }),
    { params: Promise.resolve({ id: 'post-1' }) }
  );

beforeEach(() => {
  dbError = null;
  application = null;
});

it.each([
  ['full', 409, '모집 인원이 이미 차서 다시 열 수 없습니다.'],
  ['too_small', 409, '모집 인원은 이미 수락한 인원보다 적을 수 없습니다.'],
  ['connection lost', 500, '매칭 글 수정에 실패했습니다.'],
])('answers the database error %s with %i', async (message, status, error) => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  dbError = { message };
  const res = await put({ status: 'open' });
  expect(res.status).toBe(status);
  expect(await res.json()).toEqual({ error });
});

it('saves a status change', async () => {
  expect((await put({ status: 'closed' })).status).toBe(200);
});

it.each([[null, false], ['pending', true], ['accepted', true], ['rejected', true]])('tells the applicant their own status %s', async (status, has_applied) => {
  application = status ? { id: 'a', status } : null;
  const res = await GET(new NextRequest('http://localhost/api/matching/post-1'), { params: Promise.resolve({ id: 'post-1' }) });
  expect((await res.json()).post).toMatchObject({ my_application_status: status, has_applied });
});

afterEach(() => vi.useRealTimers());

it.each([
  ['open', '09:00', 400],
  ['open', '23:00', 200],
  ['closed', '09:00', 200], // 이미 시작한 글도 마감은 언제나 된다
])('오늘 20:00에 %s로 바꾸는 %s 경기 → %i', async (status, play_time_start, expected) => {
  vi.useFakeTimers({ now: new Date('2027-01-02T11:00:00Z'), toFake: ['Date'] });
  const res = await put({ status, play_date: '2027-01-02', play_time_start });
  expect(res.status).toBe(expected);
  if (expected === 400) expect(await res.json()).toEqual({ error: '경기 시간이 지나 모집을 열 수 없습니다.' });
});

it.each([['open', 400], ['closed', 200]])('날짜가 잘못 저장된 글을 %s로 바꾸면 %i', async (status, expected) => {
  expect((await put({ status, play_date: '202701-10-02' })).status).toBe(expected);
});
