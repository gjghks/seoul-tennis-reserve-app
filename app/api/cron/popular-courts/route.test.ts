import { afterEach, expect, it, vi } from 'vitest';

vi.mock('@/lib/cronAuth', () => ({ verifyCronSecret: () => true }));
vi.mock('@/lib/popularCourts', () => ({ computePopularCourts: async () => [] }));
vi.mock('@/lib/supabaseServer', () => ({
  createServiceRoleClient: () => ({ from: () => ({ upsert: async () => ({ error: null }) }) }),
}));

afterEach(() => vi.unstubAllGlobals());

// Next.js only regenerates a stale page when someone requests it.
it('requests the sitemap so it refreshes without waiting for a crawler', async () => {
  const fetchMock = vi.fn().mockRejectedValue(new Error('down'));
  vi.stubGlobal('fetch', fetchMock);
  const { GET } = await import('./route');
  const res = await GET(new Request('http://localhost/api/cron/popular-courts'));
  expect(String(fetchMock.mock.calls[0]?.[0])).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/sitemap\.xml$/);
  expect(res.status).toBe(200);
});
