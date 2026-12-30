// @vitest-environment node
import { expect, it, vi } from 'vitest';

const tables: string[] = [];
vi.mock('@/lib/cronAuth', () => ({ verifyCronSecret: () => true }));
vi.mock('@/lib/supabaseServer', () => ({
  createServiceRoleClient: () => ({
    from: (table: string) => {
      tables.push(table);
      return { delete: () => ({ lt: () => ({ select: async () => ({ data: [], error: null }) }) }) };
    },
  }),
}));
vi.mock('@/lib/account/deleteAccount', () => ({
  describeErrorSafely: String,
  sweepOrphanedUserStorage: async () => null,
}));
vi.mock('@/lib/storage/postImages', () => ({ sweepUnreferencedPostImages: async () => null }));

it('never deletes push subscriptions by age', async () => {
  const { GET } = await import('./route');
  const res = await GET(new Request('http://localhost/api/cron/cleanup'));
  expect(res.status).toBe(200);
  expect(tables.sort()).toEqual(['court_status_cache', 'reservation_snapshots']);
});
