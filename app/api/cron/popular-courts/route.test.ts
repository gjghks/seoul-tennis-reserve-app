// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let meta = { isStale: false, isPartial: false };
const upsert = vi.fn(async () => ({ error: null }));
vi.mock('@/lib/cronAuth', () => ({ verifyCronSecret: () => true }));
vi.mock('@/lib/popularCourts', () => ({ computePopularCourts: async () => [] }));
vi.mock('@/lib/seoulApi', () => ({ getServedDataMeta: () => meta }));
vi.mock('@/lib/supabaseServer', () => ({ createServiceRoleClient: () => ({ from: () => ({ upsert }) }) }));

import { GET } from './route';

beforeEach(() => {
  upsert.mockClear();
  vi.stubGlobal('fetch', vi.fn(async () => new Response('')));
});
afterEach(() => vi.unstubAllGlobals());

it.each([
  [{ isStale: false, isPartial: false }, 1],
  [{ isStale: true, isPartial: false }, 0],
  [{ isStale: false, isPartial: true }, 0],
])('with %o it saves the ranking %i times', async (m, times) => {
  meta = m;
  expect((await GET(new Request('http://localhost/api/cron/popular-courts'))).status).toBe(200);
  expect(upsert).toHaveBeenCalledTimes(times);
});
