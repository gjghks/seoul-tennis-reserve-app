// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest';
import { GET } from './route';

const m = vi.hoisted(() => ({ tables: [] as string[], failing: '', orphans: vi.fn(), images: vi.fn() }));
vi.mock('@/lib/cronAuth', () => ({ verifyCronSecret: () => true }));
vi.mock('@/lib/supabaseServer', () => ({
  createServiceRoleClient: () => ({
    from: (table: string) => {
      m.tables.push(table);
      const result = table === m.failing ? { data: null, error: new Error('offline') } : { data: [{}], error: null };
      return { delete: () => ({ lt: () => ({ select: async () => result }) }) };
    },
  }),
}));
vi.mock('@/lib/account/deleteAccount', () => ({ describeErrorSafely: String, sweepOrphanedUserStorage: m.orphans }));
vi.mock('@/lib/storage/postImages', () => ({ sweepUnreferencedPostImages: m.images }));

const run = async () => {
  const res = await GET(new Request('http://localhost/api/cron/cleanup'));
  return { status: res.status, body: await res.json() };
};

beforeEach(() => {
  m.tables.length = 0;
  m.failing = '';
  m.orphans.mockReset().mockResolvedValue({ orphanUsers: 0 });
  m.images.mockReset().mockResolvedValue({ truncated: false });
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

it('never deletes push subscriptions by age', async () => {
  expect(await run()).toMatchObject({ status: 200, body: { ok: true, deletedSnapshots: 1, deletedCacheEntries: 1 } });
  expect(m.tables.sort()).toEqual(['court_status_cache', 'reservation_snapshots']);
});

it.each([
  ['snapshots', () => { m.failing = 'reservation_snapshots'; }],
  ['cache', () => { m.failing = 'court_status_cache'; }],
  ['orphanStorage', () => m.orphans.mockRejectedValue(new Error('offline'))],
  ['unreferencedImages', () => m.images.mockRejectedValue(new Error('offline'))],
])('reports a failed step (%s) but still runs the others', async (step, breakIt) => {
  breakIt();
  expect(await run()).toMatchObject({ status: 500, body: { ok: false, failed: [step] } });
  expect(m.tables).toHaveLength(2);
  expect(m.orphans).toHaveBeenCalled();
  expect(m.images).toHaveBeenCalled();
});
