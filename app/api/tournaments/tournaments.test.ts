import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const ID = '11111111-1111-4111-8111-111111111111';
const [P1, P2, M1] = ['a', 'b', 'c'].map((c) => `${c.repeat(8)}-1111-4111-8111-111111111111`);
const V = '2026-12-30T12:00:00.123456+00:00';

const state = vi.hoisted(() => ({
  user: null as { id: string } | null,
  tables: {} as Record<string, unknown>,
  writes: [] as { table: string; op: string; value?: unknown; filters: Record<string, unknown> }[],
  updated: [{ id: 'x' }] as unknown[],
  rpc: null as unknown as ReturnType<typeof import('vitest').vi.fn>,
}));

function client() {
  return {
    auth: { getUser: async () => ({ data: { user: state.user } }) },
    rpc: state.rpc,
    from(table: string) {
      let op = 'select';
      const filters: Record<string, unknown> = {};
      const rows = () => {
        const all = state.tables[table];
        if (table !== 'tournaments' || op !== 'select' || !all) return all ?? null;
        const row = all as Record<string, unknown>;
        return Object.entries(filters).every(([k, v]) => row[k] === v) ? row : null;
      };
      const q: Record<string, unknown> = {};
      for (const name of ['select', 'order', 'limit']) q[name] = () => q;
      q.eq = (k: string, v: unknown) => { filters[k] = v; return q; };
      for (const name of ['insert', 'update', 'delete']) {
        q[name] = (value: unknown) => { op = name; state.writes.push({ table, op, value, filters }); return q; };
      }
      q.single = async () => ({ data: { id: ID }, error: null });
      q.maybeSingle = async () => ({ data: rows(), error: null });
      q.then = (done: (r: unknown) => void) => done({ data: op === 'select' ? rows() : state.updated, count: 1, error: null });
      return q;
    },
  };
}
vi.mock('@/lib/supabaseServer', () => ({ createServerSupabaseClient: async () => client(), createServiceRoleClient: () => client() }));
vi.mock('@/lib/rateLimit', () => ({ createRateLimiter: () => async () => ({ success: true }), rateLimitResponse: vi.fn() }));

import * as list from './route';
import * as detail from './[id]/route';
import * as participants from './[id]/participants/route';
import * as draw from './[id]/draw/route';
import * as matches from './[id]/matches/route';
import * as shared from './share/[token]/route';

const FORM = { title: '월례대회', match_type: 'singles', scoring_format: 'games_6', max_participants: 8, play_date: '2027-01-03', no_ad_scoring: true };
const row = (extra = {}) => ({ ...FORM, id: ID, creator_id: 'me', share_token: P1, status: 'draft', court_count: null, updated_at: V, ...extra });
const person = (id: string, extra = {}) => ({ id, name: id[0], partner_name: null, seed_number: null, ...extra });
const call = (handler: (r: NextRequest, c: never) => Promise<Response>, body?: unknown, id = ID) =>
  handler(new NextRequest('http://localhost/api', { method: body ? 'POST' : 'GET', body: body ? JSON.stringify(body) : undefined }), { params: Promise.resolve({ id, token: id }) } as never);

beforeEach(() => {
  state.user = { id: 'me' };
  state.tables = { tournaments: row(), tournament_participants: [person(P1), person(P2)], tournament_matches: [] };
  state.writes = [];
  state.updated = [{ id: ID }];
  state.rpc = vi.fn(async () => ({ error: null }));
});

describe('access', () => {
  const all = [
    [detail.GET], [detail.PUT, { ...FORM, version: V }], [detail.DELETE], [participants.PUT, { version: V, participants: [] }],
    [draw.POST, { version: V }], [matches.PUT, { match_id: M1, winner_id: P1, seen: { p1: P1, p2: P2, winner: null } }],
  ] as unknown as [never, unknown?][];
  it('needs a login everywhere, including the list', async () => {
    state.user = null;
    for (const [handler, body] of all) expect((await call(handler, body)).status).toBe(401);
    expect((await call(list.GET as never)).status).toBe(401);
    expect((await call(list.POST as never, FORM)).status).toBe(401);
  });
  it('hides other people’s tournaments and writes nothing', async () => {
    state.user = { id: 'someone' };
    for (const [handler, body] of all) expect((await call(handler, body)).status).toBe(404);
    expect(state.writes).toEqual([]);
    expect(state.rpc).not.toHaveBeenCalled();
  });
});

describe('create and edit', () => {
  it('ignores fields the form does not own', async () => {
    expect((await call(list.POST as never, { ...FORM, is_public: true, status: 'completed', creator_id: 'x' })).status).toBe(201);
    const [value] = state.writes[0].value as Record<string, unknown>[];
    expect(value).toMatchObject({ creator_id: 'me', title: '월례대회' });
    expect(value).not.toHaveProperty('is_public');
    expect(value).not.toHaveProperty('status');
  });
  it.each([[{ title: ' ' }], [{ play_date: '2027-02-30' }], [{ max_participants: 64 }], [{ match_type: 'x' }], [{ court_count: 1.5 }], [{ location: 3 }]])(
    'rejects %j', async (bad) => {
      expect((await call(list.POST as never, { ...FORM, ...bad })).status).toBe(400);
    });
  it('keeps draw settings after the draw but allows a new date', async () => {
    state.tables.tournament_matches = [{ id: M1 }];
    state.tables.tournaments = row({ status: 'in_progress' });
    expect((await call(detail.PUT, { ...FORM, version: V, max_participants: 16 })).status).toBe(409);
    expect((await call(detail.PUT, { ...FORM, version: V, play_date: '2027-01-10' })).status).toBe(200);
  });
  it('does not change the match type or drop below the registered entries', async () => {
    expect((await call(detail.PUT, { ...FORM, version: V, match_type: 'mens_doubles' })).status).toBe(409);
    state.tables.tournament_participants = [1, 2, 3, 4, 5].map((n) => person(`${n}`));
    expect((await call(detail.PUT, { ...FORM, version: V, max_participants: 4 })).status).toBe(409);
  });
  it('reports a change made on another device', async () => {
    state.updated = [];
    expect((await call(detail.PUT, { ...FORM, version: V })).status).toBe(409);
    expect(state.writes[0].filters).toMatchObject({ updated_at: V });
  });
  it('does not save a form opened before another device changed it', async () => {
    expect((await call(detail.PUT, { ...FORM, version: '2026-12-30T11:00:00+00:00' })).status).toBe(409);
    expect(state.writes).toEqual([]);
  });
  it('restores to the right state and does not cancel a finished event', async () => {
    state.tables.tournaments = row({ status: 'cancelled' });
    state.tables.tournament_matches = [{ id: M1 }];
    await call(detail.PUT, { action: 'restore' });
    expect(state.writes[0].value).toMatchObject({ status: 'in_progress' });
    state.tables.tournaments = row({ status: 'completed' });
    expect((await call(detail.PUT, { action: 'cancel' })).status).toBe(409);
  });
});

describe('participants', () => {
  const put = (list_: unknown) => call(participants.PUT, { version: V, participants: list_ });
  it('trims names and drops a partner in singles', async () => {
    await put([{ name: ' 가 ', partner_name: '나', seed_number: 1 }]);
    expect(state.rpc.mock.calls[0][1]).toEqual({ p_tournament: ID, p_version: V, p_participants: [{ name: '가', partner_name: null, seed_number: 1 }] });
  });
  it.each([[[{ name: '' }]], [[null]], [[{ name: '가', seed_number: 0 }]], [[{ name: '가', seed_number: 1 }, { name: '나', seed_number: 1 }]],
    [Array.from({ length: 9 }, () => ({ name: '가' }))]])('rejects %j', async (bad) => {
    expect((await put(bad)).status).toBe(400);
  });
  it('needs a partner in doubles', async () => {
    state.tables.tournaments = row({ match_type: 'mens_doubles' });
    expect((await put([{ name: '가' }])).status).toBe(400);
  });
});

describe('draw', () => {
  it('assigns courts and never sends an empty id', async () => {
    state.tables.tournaments = row({ court_count: 2 });
    state.tables.tournament_participants = Array.from({ length: 6 }, (_, i) => person(`p${i}`));
    expect((await call(draw.POST, { version: V, draw_type: 'seeded' })).status).toBe(200);
    const sent = state.rpc.mock.calls[0][1];
    expect(sent.p_matches).toHaveLength(7);
    expect(sent.p_matches.every((m: { id: string }) => m.id)).toBe(true);
    for (const m of sent.p_matches) expect(m.status === 'bye' ? m.court_number === null : [1, 2].includes(m.court_number)).toBe(true);
  });
  it('spreads playable matches over the courts when there are byes', async () => {
    state.tables.tournaments = row({ court_count: 2, max_participants: 16 });
    state.tables.tournament_participants = Array.from({ length: 12 }, (_, i) => person(`p${i}`));
    await call(draw.POST, { version: V });
    const first = state.rpc.mock.calls[0][1].p_matches.filter((m: { round: number; status: string }) => m.round === 1 && m.status !== 'bye');
    expect(first.map((m: { court_number: number }) => m.court_number)).toEqual([1, 2, 1, 2]);
  });
  it('re-pairs random doubles from everyone, and needs an even number', async () => {
    state.tables.tournaments = row({ match_type: 'random_doubles' });
    state.tables.tournament_participants = [person('a', { name: '가', partner_name: '나' }), person('b', { name: '다', partner_name: '라' })];
    await call(draw.POST, { version: V });
    const { p_teams, p_matches } = state.rpc.mock.calls[0][1];
    expect(p_teams.flatMap((t: { name: string; partner_name: string }) => [t.name, t.partner_name]).sort()).toEqual(['가', '나', '다', '라']);
    expect([p_matches[0].participant1_id, p_matches[0].participant2_id].sort()).toEqual(p_teams.map((t: { id: string }) => t.id).sort());
    state.tables.tournament_participants = ['가', '나', '다', '라', '마'].map((n) => person(n));
    expect((await call(draw.POST, { version: V })).status).toBe(400);
  });
});

describe('results', () => {
  const base = { match_id: M1, winner_id: P1, score: [{ p1: 6, p2: 3 }], seen: { winner: null, p1: P1, p2: P2 } };
  it('stores a score that agrees with the winner', async () => {
    expect((await call(matches.PUT, base)).status).toBe(200);
    expect(state.rpc.mock.calls[0][1]).toMatchObject({ p_winner: P1, p_score: [{ p1: 6, p2: 3 }], p_confirm: false });
  });
  it('rejects a contradicting score and an outsider', async () => {
    expect((await call(matches.PUT, { ...base, winner_id: P2 })).status).toBe(400);
    expect((await call(matches.PUT, { ...base, winner_id: M1 })).status).toBe(400);
  });
  it('allows a walkover and clearing', async () => {
    expect((await call(matches.PUT, { ...base, score: null })).status).toBe(200);
    expect((await call(matches.PUT, { ...base, winner_id: null })).status).toBe(200);
    expect(state.rpc.mock.calls[1][1]).toMatchObject({ p_winner: null, p_score: null });
  });
  it('tells how many later results would be lost', async () => {
    state.rpc = vi.fn(async () => ({ error: { message: 'downstream:2' } }));
    const response = await call(matches.PUT, base);
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ code: 'downstream', count: 2 });
  });
});

describe('shared link', () => {
  it('opens without login and leaks neither owner nor token', async () => {
    state.user = null;
    const response = await call(shared.GET, undefined, P1);
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toContain('no-store');
    expect((await response.json()).participants).toHaveLength(2);
    const { VIEW_COLUMNS } = await import('@/lib/tournament/server');
    expect(VIEW_COLUMNS).not.toMatch(/creator_id|share_token/);
  });
  it.each(['wrong', M1])('is closed for %s', async (token) => {
    expect((await call(shared.GET, undefined, token)).status).toBe(404);
  });
});
