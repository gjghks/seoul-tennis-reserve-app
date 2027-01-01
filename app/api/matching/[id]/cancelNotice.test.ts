// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

type Post = { id: string; author_id: string; status: string; play_date: string; play_time_start: string; court_name: string };
type Application = { post_id: string; applicant_id: string; status: string };
let posts: Post[];
let applications: Application[];
let readError: { message: string } | null;
const push = vi.fn();

vi.mock('@/lib/rateLimit', () => ({ createRateLimiter: () => async () => ({ success: true, resetTime: 0 }) }));
vi.mock('@/lib/pushNotification', () => ({ sendPushToUser: (...args: unknown[]) => push(...args) }));
vi.mock('@/lib/postContacts', () => ({ parseContact: () => ({ action: 'keep' }), writeContact: async () => {}, readContact: async () => null }));
// 조건을 실제로 적용하는 작은 DB. 글을 지우면 신청도 함께 지워진다.
vi.mock('@/lib/supabaseServer', () => {
  const from = (table: string) => {
    const filters: ((row: Record<string, unknown>) => boolean)[] = [];
    let action = 'select';
    let values: object = {};
    const run = () => {
      if (table === 'match_applications') {
        return readError ? { data: null, error: readError } : { data: applications.filter((a) => filters.every((f) => f(a))), error: null };
      }
      const rows = posts.filter((p) => filters.every((f) => f(p)));
      if (action === 'update') rows.forEach((row) => Object.assign(row, values));
      if (action === 'delete') {
        posts = posts.filter((p) => !rows.includes(p));
        applications = applications.filter((a) => !rows.some((p) => p.id === a.post_id));
      }
      return { data: rows.map((row) => ({ ...row })), error: null };
    };
    const query = {
      select: () => query,
      update: (v: object) => { action = 'update'; values = v; return query; },
      delete: () => { action = 'delete'; return query; },
      eq: (k: string, v: unknown) => { filters.push((row) => row[k] === v); return query; },
      in: (k: string, v: unknown[]) => { filters.push((row) => v.includes(row[k])); return query; },
      single: async () => {
        const { data } = run();
        return data?.length === 1 ? { data: data[0], error: null } : { data: null, error: { code: 'PGRST116', message: 'no rows' } };
      },
      maybeSingle: async () => ({ data: run().data?.[0] ?? null, error: null }),
      then: (resolve: (v: unknown) => void) => resolve(run()),
    };
    return query;
  };
  return { createServerSupabaseClient: async () => ({ from, auth: { getUser: async () => ({ data: { user: { id: 'me' } }, error: null }) } }) };
});

import { DELETE, PUT } from './route';

const context = { params: Promise.resolve({ id: 'p' }) };
const url = 'http://localhost/api/matching/p';
const save = (status: string) => PUT(new NextRequest(url, {
  method: 'PUT',
  body: JSON.stringify({ play_date: posts[0]?.play_date ?? '2999-01-10', play_time_start: posts[0]?.play_time_start ?? '10:00', court_name: '코트', district: '중구', match_type: 'singles', title: '제목', max_participants: 3, status }),
}), context);
const remove = () => DELETE(new NextRequest(url, { method: 'DELETE' }), context);
const told = () => push.mock.calls.map(([user]) => user);

beforeEach(() => {
  vi.clearAllMocks();
  readError = null;
  posts = [{ id: 'p', author_id: 'me', status: 'closed', play_date: '2999-01-10', play_time_start: '10:00:00', court_name: '코트' }];
  applications = [
    { post_id: 'p', applicant_id: 'a', status: 'accepted' },
    { post_id: 'p', applicant_id: 'b', status: 'accepted' },
    { post_id: 'p', applicant_id: 'waiting', status: 'pending' },
    { post_id: 'p', applicant_id: 'refused', status: 'rejected' },
    { post_id: 'other', applicant_id: 'c', status: 'accepted' },
  ];
});

it('tells every accepted member once when the author cancels', async () => {
  expect((await save('cancelled')).status).toBe(200);
  expect(told()).toEqual(['a', 'b']);
  expect(push).toHaveBeenCalledWith('a', { title: '매칭 취소', body: '1월 10일 코트 매칭이 취소되었습니다', url: '/matching/p' });
  const again = await save('cancelled');
  expect(again.status).toBe(409);
  expect(await again.json()).toEqual({ error: '이미 끝났거나 취소된 매칭입니다.' });
  expect(told()).toEqual(['a', 'b']);
});

it.each(['open', 'closed', 'completed'])('sends nothing when the status becomes %s', async (status) => {
  expect((await save(status)).status).toBe(200);
  expect(push).not.toHaveBeenCalled();
});

it('tells accepted members when the author deletes the post, and links to the list', async () => {
  expect((await remove()).status).toBe(200);
  expect(told()).toEqual(['a', 'b']);
  expect(push).toHaveBeenCalledWith('a', { title: '매칭 취소', body: '1월 10일 코트 매칭이 취소되었습니다', url: '/matching' });
  await remove();
  expect(told()).toEqual(['a', 'b']);
});

it.each([
  ['already cancelled', { status: 'cancelled' }],
  ['completed', { status: 'completed' }],
  ['past', { play_date: '2020-01-10' }],
  ["someone else's", { author_id: 'other' }],
])('sends nothing when a post that is %s is deleted', async (_, change) => {
  Object.assign(posts[0], change);
  await remove();
  expect(push).not.toHaveBeenCalled();
});

it('sends nothing when a past match is cancelled', async () => {
  posts[0].play_date = '2020-01-10';
  expect((await save('cancelled')).status).toBe(200);
  expect(push).not.toHaveBeenCalled();
});

afterEach(() => vi.useRealTimers());

it.each([
  ['2027-03-01T00:59:00Z', ['a', 'b']], // 09:59 KST
  ['2027-03-01T01:00:00Z', []], // 10:00 KST, 시작한 경기
])('at %s a 10:00 match tells %j', async (now, expected) => {
  vi.useFakeTimers({ now: new Date(now), toFake: ['Date'] });
  posts[0].play_date = '2027-03-01';
  const saved = { posts: [{ ...posts[0] }], applications: [...applications] };
  await save('cancelled');
  expect(told()).toEqual(expected);
  push.mockClear();
  ({ posts, applications } = saved);
  await remove();
  expect(told()).toEqual(expected);
});

it.each(['open', 'closed', 'completed'])('does not bring a cancelled match back as %s', async (status) => {
  posts[0].status = 'cancelled';
  expect((await save(status)).status).toBe(409);
  expect(posts[0].status).toBe('cancelled');
});

it('keeps the post when it cannot tell who has to be told', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  readError = { message: 'connection lost' };
  expect((await remove()).status).toBe(500);
  expect((await save('cancelled')).status).toBe(500);
  expect(posts).toMatchObject([{ status: 'closed' }]);
  expect(push).not.toHaveBeenCalled();
});
