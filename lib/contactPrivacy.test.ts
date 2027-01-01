import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

type Row = Record<string, unknown>;
type Call = { table: string; op: string; columns?: string; payload?: unknown };

const calls: Call[] = [];
const results: Record<string, { data: unknown; error: unknown; count?: number }> = {};
let user: { id: string; email?: string } | null = null;

// Minimal PostgREST builder: records each call, resolves to results[`${table}.${op}`].
function builder(table: string) {
  const call: Call = { table, op: 'select' };
  calls.push(call);
  const result = () => results[`${table}.${call.op}`] ?? { data: null, error: null };
  const b: Record<string, unknown> = {
    select: (columns = '*') => { call.columns = columns; return b; },
    then: (ok: (v: unknown) => unknown, bad?: (e: unknown) => unknown) => Promise.resolve(result()).then(ok, bad),
  };
  for (const op of ['insert', 'update', 'upsert', 'delete']) {
    b[op] = (payload: unknown) => { call.op = op; call.payload = payload; return b; };
  }
  for (const m of ['eq', 'or', 'in', 'gte', 'order', 'range', 'single', 'maybeSingle']) b[m] = () => b;
  return b;
}

vi.mock('@/lib/supabaseServer', () => ({
  createServerSupabaseClient: vi.fn(async () => ({
    from: (table: string) => builder(table),
    rpc: vi.fn(async () => ({ data: null, error: null })),
    auth: { getUser: async () => ({ data: { user }, error: null }) },
  })),
}));
vi.mock('@/lib/rateLimit', () => ({ createRateLimiter: () => async () => ({ success: true, resetTime: 0 }) }));

const contact = { contact_type: 'phone', contact_info: 'SECRET' };
const matchBody = {
  play_date: '2999-01-01', play_time_start: '10:00', court_name: 'c', district: 'd',
  match_type: 'singles', title: 'title',
};
const transferBody = { ...matchBody, ...contact };

const kinds = [
  {
    name: 'transfers', posts: 'court_transfers', contacts: 'transfer_contacts', apps: 'transfer_interests',
    owner: 'seller_id', key: 'transfer_id', item: 'transfer', body: transferBody,
    list: () => import('@/app/api/transfers/route'), detail: () => import('@/app/api/transfers/[id]/route'),
  },
  {
    name: 'matching', posts: 'match_posts', contacts: 'match_post_contacts', apps: 'match_applications',
    owner: 'author_id', key: 'post_id', item: 'post', body: matchBody,
    list: () => import('@/app/api/matching/route'), detail: () => import('@/app/api/matching/[id]/route'),
  },
] as const;

const ctx = { params: Promise.resolve({ id: 'p1' }) };
const req = (method = 'GET', body?: Row) =>
  new NextRequest('http://localhost/api/x', { method, ...(body ? { body: JSON.stringify(body) } : {}) });
const find = (table: string, op: string) => calls.filter((c) => c.table === table && c.op === op);

beforeEach(() => {
  calls.length = 0;
  for (const k of Object.keys(results)) delete results[k];
  results['users.select'] = { data: { nickname: '닉네임' }, error: null };
  user = null;
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe.each(kinds)('$name contact privacy', (k) => {
  const post = { id: 'p1', [k.owner]: 'owner', title: 'title' };
  const get = async () => {
    const res = await (await k.detail()).GET(req(), ctx);
    return { status: res.status, item: ((await res.json()) as Record<string, Row>)[k.item] };
  };

  it('list never selects every column or a contact column', async () => {
    results[`${k.posts}.select`] = { data: [post], error: null, count: 1 };
    await (await k.list()).GET(req());
    const { columns } = find(k.posts, 'select')[0];
    expect(columns).not.toContain('*');
    expect(columns).not.toContain('contact');
  });

  it('does not even query the contact for anonymous or pending users', async () => {
    results[`${k.posts}.select`] = { data: post, error: null };
    results[`${k.contacts}.select`] = { data: contact, error: null };
    expect((await get()).item.contact_info ?? null).toBeNull();
    user = { id: 'other' };
    results[`${k.apps}.select`] = { data: { id: 'a', status: 'pending' }, error: null };
    expect((await get()).item.contact_info ?? null).toBeNull();
    expect(find(k.contacts, 'select')).toHaveLength(0);
  });

  it('returns the contact to the owner and to an accepted user', async () => {
    results[`${k.posts}.select`] = { data: post, error: null };
    results[`${k.contacts}.select`] = { data: contact, error: null };
    user = { id: 'owner' };
    expect((await get()).item).toMatchObject(contact);
    user = { id: 'other' };
    results[`${k.apps}.select`] = { data: { id: 'a', status: 'accepted' }, error: null };
    expect((await get()).item).toMatchObject(contact);
  });

  it('reports an error instead of pretending there is no contact', async () => {
    results[`${k.posts}.select`] = { data: post, error: null };
    results[`${k.contacts}.select`] = { data: null, error: { message: 'boom' } };
    user = { id: 'owner' };
    expect((await get()).status).toBe(500);
  });

  it('create stores the contact only in the private table', async () => {
    user = { id: 'owner' };
    results[`${k.posts}.insert`] = { data: post, error: null };
    const res = await (await k.list()).POST(req('POST', { ...k.body, ...contact }));
    expect(res.status).toBe(201);
    expect(JSON.stringify(find(k.posts, 'insert')[0].payload)).not.toContain('contact');
    expect(find(k.contacts, 'upsert')[0].payload).toEqual({ [k.key]: 'p1', ...contact });
  });

  it('create removes the post when the contact cannot be saved', async () => {
    user = { id: 'owner' };
    results[`${k.posts}.insert`] = { data: post, error: null };
    results[`${k.contacts}.upsert`] = { data: null, error: { message: 'boom' } };
    const res = await (await k.list()).POST(req('POST', { ...k.body, ...contact }));
    expect(res.status).toBe(500);
    expect(find(k.posts, 'delete')).toHaveLength(1);
  });

  it('create rejects an invalid contact before writing anything', async () => {
    user = { id: 'owner' };
    const res = await (await k.list()).POST(req('POST', { ...k.body, contact_info: 'x'.repeat(101) }));
    expect(res.status).toBe(400);
    expect(find(k.posts, 'insert')).toHaveLength(0);
  });

  it('a status update without a contact leaves the stored contact alone', async () => {
    user = { id: 'owner' };
    results[`${k.posts}.select`] = { data: post, error: null };
    results[`${k.posts}.update`] = { data: post, error: null };
    const res = await (await k.detail()).PUT(req('PUT', { ...k.body, contact_info: null, status: 'completed' }), ctx);
    expect(res.status).toBe(200);
    expect(calls.filter((c) => c.table === k.contacts)).toHaveLength(0);
    expect(JSON.stringify(find(k.posts, 'update')[0].payload)).not.toContain('contact');
  });

  it('an update with a contact writes the private table', async () => {
    user = { id: 'owner' };
    results[`${k.posts}.select`] = { data: post, error: null };
    results[`${k.posts}.update`] = { data: post, error: null };
    await (await k.detail()).PUT(req('PUT', { ...k.body, ...contact }), ctx);
    expect(find(k.contacts, 'upsert')[0].payload).toEqual({ [k.key]: 'p1', ...contact });
  });
});

const post = (path: string, load: () => Promise<{ POST: (r: NextRequest, c: typeof ctx) => Promise<Response> }>, body: Row, target?: [string, Row]) =>
  ({ path, load, body, target });
describe.each([
  post('match_posts', () => import('@/app/api/matching/route'), matchBody),
  post('court_transfers', () => import('@/app/api/transfers/route'), transferBody),
  post('match_applications', () => import('@/app/api/matching/[id]/apply/route'), {}, ['match_posts', { author_id: 'owner', status: 'open' }]),
  post('transfer_interests', () => import('@/app/api/transfers/[id]/interest/route'), {}, ['court_transfers', { seller_id: 'owner', status: 'available' }]),
])('public name in $path', ({ path, load, body, target }) => {
  const send = async () => {
    user = { id: 'me' };
    if (target) results[`${target[0]}.select`] = { data: target[1], error: null };
    results[`${path}.insert`] = { data: { id: 'x' }, error: null };
    return (await load()).POST(req('POST', body), ctx);
  };

  it('stores the nickname and never reads the account name', async () => {
    expect((await send()).status).toBe(201);
    expect(JSON.stringify(find(path, 'insert')[0].payload)).toContain('닉네임');
    expect(find('users', 'select')[0].columns).toBe('nickname');
  });

  it.each([[{ nickname: null }], [{ nickname: '' }], [null]])('saves nothing without a nickname (%j)', async (row) => {
    results['users.select'] = { data: row, error: null };
    const res = await send();
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe('nickname_required');
    expect(find(path, 'insert')).toHaveLength(0);
  });

  it('does not blame the nickname when it cannot be read', async () => {
    results['users.select'] = { data: null, error: { message: 'boom' } };
    expect((await send()).status).toBe(500);
    expect(find(path, 'insert')).toHaveLength(0);
  });
});
