// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

type Result = { data: unknown; error: { code?: string; message: string } | null };
let tables: Record<string, Result>;
let authError: { name: string; status: number } | null = null;
vi.mock('@/lib/rateLimit', () => ({ createRateLimiter: () => async () => ({ success: true, resetTime: 0 }) }));
vi.mock('@/lib/pushNotification', () => ({ sendPushToUser: vi.fn() }));
vi.mock('@/lib/postContacts', async (original) => ({ ...(await original<object>()), readContact: async () => null }));
vi.mock('@/lib/supabaseServer', () => ({
  createServerSupabaseClient: async () => ({
    auth: { getUser: async () => ({ data: { user: authError ? null : { id: 'me' } }, error: authError }) },
    from: (table: string) => {
      const answer = async () => tables[table];
      const query: Record<string, unknown> = { single: answer, maybeSingle: answer, then: (done: (r: Result) => unknown) => done(tables[table]) };
      for (const m of ['select', 'eq', 'order']) query[m] = () => query;
      return query;
    },
  }),
}));

import { GET as match } from './matching/[id]/route';
import { GET as record } from './records/[id]/route';
import { GET as transfer, PUT as changeTransfer } from './transfers/[id]/route';
import { GET as interest, POST as express } from './transfers/[id]/interest/route';

const context = { params: Promise.resolve({ id: 'x' }) };
const ask = async (get: typeof transfer) => (await get(new NextRequest('http://localhost/x'), context)).status;
const broken: Result = { data: null, error: { message: 'connection lost' } };

beforeEach(() => {
  authError = null;
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

it.each([
  ['매칭', match, 'match_posts'],
  ['기록', record, 'game_records'],
  ['양도', transfer, 'court_transfers'],
  ['관심', interest, 'court_transfers'],
])('%s: 없는 글과 잘못된 주소는 404, 조회 실패는 500', async (_, get, table) => {
  for (const code of ['PGRST116', '22P02']) {
    tables = { [table]: { data: null, error: { code, message: 'x' } } };
    expect(await ask(get as typeof transfer)).toBe(404);
  }
  tables = { [table]: broken };
  expect(await ask(get as typeof transfer)).toBe(500);
});

it.each([
  ['매칭 작성자', match, 'match_posts', { author_id: 'me' }, 'match_applications'],
  ['매칭 신청자', match, 'match_posts', { author_id: 'a' }, 'match_applications'],
  ['양도 구매자', transfer, 'court_transfers', { seller_id: 'a' }, 'transfer_interests'],
  ['관심 판매자', interest, 'court_transfers', { seller_id: 'me' }, 'transfer_interests'],
  ['관심 구매자', interest, 'court_transfers', { seller_id: 'a' }, 'transfer_interests'],
])('%s: 신청을 조회하지 못한 것을 신청이 없다고 하지 않는다', async (_, get, table, row, list) => {
  tables = { [table]: { data: row, error: null }, [list]: broken };
  expect(await ask(get as typeof transfer)).toBe(500);
});

const DETAILS = [
  ['매칭', match, 200],
  ['양도', transfer, 200],
  ['관심', interest, 200],
  ['기록', record, 401],
] as const;
it.each(DETAILS)('%s: 로그인 서버가 답하지 않는 것을 로그아웃으로 여기지 않는다', async (_, get, loggedOut) => {
  tables = { match_posts: { data: { author_id: 'a' }, error: null }, court_transfers: { data: { seller_id: 'a' }, error: null } };
  for (const [name, status] of [['AuthRetryableFetchError', 0], ['AuthRetryableFetchError', 503], ['AuthApiError', 500], ['AuthApiError', 429]] as const) {
    authError = { name, status };
    expect(await ask(get as typeof transfer)).toBe(500);
  }
  for (const [name, status] of [['AuthSessionMissingError', 400], ['AuthApiError', 403]] as const) {
    authError = { name, status };
    expect(await ask(get as typeof transfer)).toBe(loggedOut);
  }
});

it.each([['관심 표시', express, 'POST', {}], ['양도 완료', changeTransfer, 'PUT', { status: 'completed' }]])('%s: 조회 실패를 글이 없다고 하지 않는다', async (_, send, method, body) => {
  const press = async () => (await send(new NextRequest('http://localhost/x', { method, body: JSON.stringify(body) }), context)).status;
  tables = { court_transfers: broken };
  expect(await press()).toBe(500);
  tables = { court_transfers: { data: null, error: { code: 'PGRST116', message: 'x' } } };
  expect(await press()).toBe(404);
});
