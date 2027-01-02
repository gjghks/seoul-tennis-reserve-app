// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const rpc = vi.fn();
const push = vi.fn();
const getUser = vi.fn();
const from = vi.fn();
vi.mock('@/lib/rateLimit', () => ({ createRateLimiter: () => async () => ({ success: true, resetTime: 0 }) }));
vi.mock('@/lib/pushNotification', () => ({ sendPushToUser: (...args: unknown[]) => push(...args) }));
vi.mock('@/lib/supabaseServer', () => ({ createServerSupabaseClient: async () => ({ rpc, from, auth: { getUser } }) }));

import { DELETE, PATCH, POST } from './route';

const context = { params: Promise.resolve({ id: 'post-1' }) };
const patch = (body: unknown) =>
  PATCH(new NextRequest('http://localhost/api/matching/post-1/apply', { method: 'PATCH', body: JSON.stringify(body) }), context);
const withdraw = () => DELETE(new NextRequest('http://localhost/api/matching/post-1/apply', { method: 'DELETE' }), context);

beforeEach(() => {
  vi.clearAllMocks();
  getUser.mockResolvedValue({ data: { user: { id: 'me' } }, error: null });
});

it('decides through the locking function and notifies the applicant', async () => {
  rpc.mockResolvedValue({ data: 'applicant-1', error: null });
  const res = await patch({ application_id: 'app-1', status: 'accepted' });
  expect(res.status).toBe(200);
  expect(rpc).toHaveBeenCalledWith('match_decide_application', { p_post: 'post-1', p_application: 'app-1', p_status: 'accepted' });
  expect(push).toHaveBeenCalledWith('applicant-1', expect.objectContaining({ title: '✅ 매칭 수락' }));
});

it.each([
  ['full', 409, '모집 인원이 이미 찼습니다.'],
  ['decided', 409, '이미 처리된 신청입니다.'],
  ['not_open', 409, '이미 끝났거나 취소된 매칭입니다.'],
  ['not_found', 404, '신청 내역을 찾을 수 없습니다.'],
  ['connection lost', 500, '처리하지 못했습니다. 잠시 후 다시 시도해주세요.'],
])('answers %s with %i and sends no push', async (message, status, error) => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  rpc.mockResolvedValue({ data: null, error: { message } });
  const res = await patch({ application_id: 'app-1', status: 'accepted' });
  expect(res.status).toBe(status);
  expect(await res.json()).toEqual({ error });
  expect(push).not.toHaveBeenCalled();
});

it('rejects an unknown decision before touching the database', async () => {
  expect((await patch({ application_id: 'app-1', status: 'pending' })).status).toBe(400);
  expect(rpc).not.toHaveBeenCalled();
});

it('withdraws in one step', async () => {
  rpc.mockResolvedValue({ data: null, error: null });
  expect((await withdraw()).status).toBe(200);
  expect(rpc).toHaveBeenCalledWith('match_withdraw_application', { p_post: 'post-1' });
  rpc.mockResolvedValue({ data: null, error: { message: 'not_found' } });
  expect((await withdraw()).status).toBe(404);
});

it('tells the author only when the database says an accepted member left', async () => {
  rpc.mockResolvedValue({ data: null, error: null });
  await withdraw();
  rpc.mockResolvedValue({ data: null, error: { message: 'not_found' } });
  await withdraw();
  expect(push).not.toHaveBeenCalled();
  rpc.mockResolvedValue({ data: 'author', error: null });
  expect((await withdraw()).status).toBe(200);
  expect(push).toHaveBeenCalledTimes(1);
  expect(push).toHaveBeenCalledWith('author', expect.objectContaining({ title: '매칭 참가 취소', url: '/matching/post-1' }));
});

afterEach(() => vi.useRealTimers());

it('refuses an application once the play date has passed in KST', async () => {
  vi.useFakeTimers({ now: new Date('2026-12-31T15:30:00Z'), toFake: ['Date'] }); // 2027-01-01 00:30 KST
  const query = { select: () => query, eq: () => query, single: async () => ({ data: { author_id: 'author', status: 'open', play_date: '2026-12-31' } }) };
  from.mockReturnValue(query);
  const res = await POST(new NextRequest('http://localhost/api/matching/post-1/apply', { method: 'POST', body: '{}' }), context);
  expect(res.status).toBe(400);
  expect(await res.json()).toEqual({ error: '모집이 마감된 매칭 글입니다.' });
  expect(from).toHaveBeenCalledTimes(1);
});

it('refuses an application once the match has started today', async () => {
  vi.useFakeTimers({ now: new Date('2027-01-02T11:00:00Z'), toFake: ['Date'] }); // 20:00 KST
  const row: Record<string, string> = { author_id: 'author', status: 'open', play_date: '2027-01-02', play_time_start: '09:00' };
  let columns: string[] = [];
  const query = {
    select: (list: string) => { columns = list.split(', '); return query; },
    eq: () => query,
    single: async () => ({ data: Object.fromEntries(columns.map((column) => [column, row[column]])) }),
  };
  from.mockReturnValue(query);
  const res = await POST(new NextRequest('http://localhost/api/matching/post-1/apply', { method: 'POST', body: '{}' }), context);
  expect(res.status).toBe(400);
  expect(await res.json()).toEqual({ error: '모집이 마감된 매칭 글입니다.' });
  expect(push).not.toHaveBeenCalled();
});
