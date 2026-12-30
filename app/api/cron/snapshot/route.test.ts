// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest';

let meta = { isStale: false, isPartial: false };
const insert = vi.fn(async () => ({ error: null }));
vi.mock('@/lib/cronAuth', () => ({ verifyCronSecret: () => true }));
vi.mock('@/lib/seoulApi', () => ({
  fetchTennisDataWithStatuses: async () => Array.from({ length: 20 }, (_, i) => ({ SVCID: `S${i}`, AREANM: '중구', SVCSTATNM: '접수중', PAYATNM: '유료' })),
  getServedDataMeta: () => meta,
}));
vi.mock('@/lib/supabaseServer', () => ({ createServiceRoleClient: () => ({ from: () => ({ insert }) }) }));

import { GET } from './route';

const run = async () => (await GET(new Request('http://localhost/api/cron/snapshot'))).json();

beforeEach(() => {
  insert.mockClear();
  meta = { isStale: false, isPartial: false };
});

it('records a complete, current list', async () => {
  await run();
  expect(insert).toHaveBeenCalledTimes(1);
});

it.each([{ isStale: true, isPartial: false }, { isStale: false, isPartial: true }])('does not record %o as a new measurement', async (m) => {
  meta = m;
  expect(await run()).toMatchObject({ skipped: true });
  expect(insert).not.toHaveBeenCalled();
});
