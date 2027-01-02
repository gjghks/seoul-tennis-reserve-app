// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const ID = '11111111-1111-4111-8111-111111111111';
type Row = Record<string, unknown>;
type Reply = { data: unknown; error: unknown };

const state = vi.hoisted(() => ({
  /** 이미 저장된 행과 연락처 */
  stored: null as Record<string, unknown> | null,
  contact: null as unknown,
  contactFails: false,
  lookupFails: false,
  calls: [] as { table: string; op: string; payload?: unknown }[],
}));

vi.mock('@/lib/rateLimit', () => ({ createRateLimiter: () => async () => ({ success: true, resetTime: 0 }), rateLimitResponse: vi.fn() }));
vi.mock('@/lib/supabaseServer', () => {
  const from = (table: string) => {
    const call = { table, op: 'select', payload: undefined as unknown };
    const filters: Row = {};
    state.calls.push(call);
    const reply = (): Reply => {
      if (table === 'users') return { data: { nickname: '회원' }, error: null };
      if (table.endsWith('_contacts')) {
        if (call.op === 'select') return { data: state.contact, error: null };
        return { data: null, error: state.contactFails ? { message: 'contact' } : null };
      }
      if (call.op === 'insert') {
        const [row] = call.payload as Row[];
        return state.stored ? { data: null, error: { code: '23505', message: 'duplicate key' } } : { data: { id: 'new', ...row }, error: null };
      }
      if (call.op === 'select' && state.lookupFails) return { data: null, error: { message: 'connection lost' } };
      const { stored } = state;
      return { data: stored && Object.entries(filters).every(([k, v]) => stored[k] === v) ? stored : null, error: null };
    };
    const q: Row = { select: () => q, eq: (k: string, v: unknown) => { filters[k] = v; return q; } };
    for (const op of ['insert', 'upsert', 'delete']) q[op] = (payload: unknown) => { call.op = op; call.payload = payload; return q; };
    q.single = q.maybeSingle = async () => reply();
    q.then = (done: (r: Reply) => unknown) => Promise.resolve(reply()).then(done);
    return q;
  };
  const client = { from, auth: { getUser: async () => ({ data: { user: { id: 'me' } }, error: null }) } };
  return { createServerSupabaseClient: async () => client, createServiceRoleClient: () => client };
});

import * as records from './records/route';
import * as matching from './matching/route';
import * as transfers from './transfers/route';
import * as tournaments from './tournaments/route';

const post = { play_date: '2999-01-01', play_time_start: '10:00', court_name: '코트', district: '중구', title: '제목입니다', contact_type: 'kakao', contact_info: 'kakao-id' };
const ROUTES = [
  { table: 'game_records', owner: 'user_id', send: records.POST, contacts: null, body: {
    played_at: '2027-01-01T10:00:00+09:00', court_name: '코트', match_type: 'singles', match_format: '6game_1set',
    score: { sets: [{ my: 6, opp: 3 }] }, result: 'win',
  } },
  { table: 'match_posts', owner: 'author_id', send: matching.POST, contacts: 'match_post_contacts', body: { ...post, match_type: 'singles' } },
  { table: 'court_transfers', owner: 'seller_id', send: transfers.POST, contacts: 'transfer_contacts', body: { ...post, is_free: true } },
  { table: 'tournaments', owner: 'creator_id', send: tournaments.POST, contacts: null, body: {
    title: '월례대회', match_type: 'singles', scoring_format: 'games_6', max_participants: 8, play_date: '2027-01-03',
  } },
];

const ops = (table: string, op: string) => state.calls.filter((c) => c.table === table && c.op === op);

beforeEach(() => {
  Object.assign(state, { stored: null, contact: null, contactFails: false, lookupFails: false, calls: [] });
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe.each(ROUTES)('$table: request_id', ({ table, owner, send, contacts, body }) => {
  const create = async (request_id?: unknown) => {
    const res = await send(new NextRequest('http://localhost/api', { method: 'POST', body: JSON.stringify({ ...body, request_id }) }));
    return { status: res.status, json: await res.json() };
  };

  it('있으면 새 행의 id로 쓰고, 없으면 DB가 정하게 둔다', async () => {
    expect((await create(ID)).status).toBe(201);
    expect((await create()).status).toBe(201);
    expect((await create(null)).status).toBe(201);
    const rows = ops(table, 'insert').map(({ payload }) => (payload as Row[])[0]);
    expect(rows[0].id).toBe(ID);
    for (const row of rows.slice(1)) expect(row).not.toHaveProperty('id');
  });

  it.each(['abc', 1, '', { a: 1 }])('모양이 틀리면(%j) 저장하지 않는다', async (bad) => {
    expect((await create(bad)).status).toBe(400);
    expect(ops(table, 'insert')).toEqual([]);
  });

  it('다시 보낸 요청에는 저장된 내 행을 처음과 같은 모양에 repeated만 더해 답한다', async () => {
    const first = await create(ID);
    state.stored = { id: ID, [owner]: 'me', title: '저장된 글' };
    state.contact = { contact_type: 'kakao', contact_info: 'kakao-id' };
    state.calls = [];
    const again = await create(ID);
    expect(again.status).toBe(201);
    expect(first.json).not.toHaveProperty('repeated');
    expect(again.json.repeated).toBe(true);
    expect(Object.keys(again.json)).toEqual([...Object.keys(first.json), 'repeated']);
    expect(JSON.stringify(again.json)).toContain(ID);
    expect(state.calls.filter((c) => c.op === 'upsert' || c.op === 'delete')).toEqual([]);
  });

  it('다른 회원의 행이면 내용을 알리지도 바꾸지도 않는다', async () => {
    state.stored = { id: ID, [owner]: 'other', title: '남의 글' };
    const { status, json } = await create(ID);
    expect(status).toBe(409);
    expect(Object.keys(json)).toEqual(['error']);
    expect(JSON.stringify(json)).not.toContain('남의 글');
    expect(state.calls.filter((c) => c.op === 'upsert' || c.op === 'delete')).toEqual([]);
  });

  it('저장된 행을 읽지 못하면 성공으로 답하지 않는다', async () => {
    state.stored = { id: ID, [owner]: 'me' };
    state.lookupFails = true;
    expect((await create(ID)).status).toBe(500);
  });

  it.runIf(contacts)('앞 요청이 연락처를 저장하지 못했으면 이번에 저장한다', async () => {
    state.stored = { id: ID, [owner]: 'me' };
    expect((await create(ID)).status).toBe(201);
    expect(ops(contacts!, 'upsert').map((c) => c.payload)).toEqual([expect.objectContaining({ contact_info: 'kakao-id' })]);
  });

  it.runIf(contacts)('연락처 저장이 실패하면 새로 만든 글만 지운다', async () => {
    state.contactFails = true;
    expect((await create(ID)).status).toBe(500);
    expect(ops(table, 'delete')).toHaveLength(1);
    state.stored = { id: ID, [owner]: 'me' };
    state.calls = [];
    expect((await create(ID)).status).toBe(500);
    expect(ops(table, 'delete')).toEqual([]);
  });
});
