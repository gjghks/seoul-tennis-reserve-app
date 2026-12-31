// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const calls: [string, unknown, unknown[][]][] = [];
let fail = '';
vi.mock('@/lib/cronAuth', () => ({ verifyCronSecret: () => true }));
vi.mock('@/lib/supabaseServer', () => ({
  createServiceRoleClient: () => ({
    from: (table: string) => ({
      update: (values: { status: string }) => {
        const filters: unknown[][] = [];
        calls.push([table, values.status, filters]);
        const q = {
          eq: (...f: unknown[]) => (filters.push(f), q),
          in: (...f: unknown[]) => (filters.push(f), q),
          lt: (...f: unknown[]) => (filters.push(f), q),
          select: async () => (table === fail ? { data: null, error: { message: 'down' } } : { data: [{ id: 1 }], error: null }),
        };
        return q;
      },
    }),
  }),
}));

import { GET } from './route';

const run = () => GET(new Request('http://localhost/api/cron/expire-transfers'));

beforeEach(() => {
  calls.length = 0;
  fail = '';
  vi.useFakeTimers({ now: new Date('2026-12-31T15:30:00Z'), toFake: ['Date'] }); // 1/1 00:30 KST
});
afterEach(() => vi.useRealTimers());

it('closes open match posts and expires transfers whose KST date has passed', async () => {
  expect(await (await run()).json()).toEqual({ ok: true, expiredCount: 1, closedMatchCount: 1 });
  expect(calls).toEqual([
    ['match_posts', 'closed', [['status', 'open'], ['play_date', '2027-01-01']]],
    ['court_transfers', 'expired', [['status', ['available', 'reserved']], ['play_date', '2027-01-01']]],
  ]);
});

it('still expires transfers when closing match posts fails, and reports the failure', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  fail = 'match_posts';
  expect((await run()).status).toBe(500);
  expect(calls.map(([table]) => table)).toEqual(['match_posts', 'court_transfers']);
});
