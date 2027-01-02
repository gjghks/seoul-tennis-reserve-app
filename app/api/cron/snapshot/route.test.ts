// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest';

let meta = { isStale: false, isPartial: false };
const insert = vi.fn(async (_rows: unknown) => ({ error: null }));
const fetchCourts = vi.fn(async (_options?: unknown) => Array.from({ length: 20 }, (_, i) => ({ SVCID: `S${i}`, AREANM: '중구', SVCSTATNM: ['접수중', '예약마감', '접수종료', '안내중'][i % 4], PAYATNM: '유료' })));
vi.mock('@/lib/cronAuth', () => ({ verifyCronSecret: () => true }));
vi.mock('@/lib/seoulApi', () => ({
  fetchTennisDataWithStatuses: (options?: unknown) => fetchCourts(options),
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
  // 끝났거나 시작 전인 회차는 마감으로 세지 않는다.
  expect(insert).toHaveBeenCalledWith([expect.objectContaining({ total_courts: 20, available_courts: 5, booked_courts: 15, full_courts: 5 })]);
});

it.each([{ isStale: true, isPartial: false }, { isStale: false, isPartial: true }])('does not record %o as a new measurement', async (m) => {
  meta = m;
  expect(await run()).toMatchObject({ skipped: true });
  expect(insert).not.toHaveBeenCalled();
});

it('서울시가 한 번 실패해도 재시도까지 기다려 측정값을 빠뜨리지 않는다', async () => {
  await run();
  expect(fetchCourts).toHaveBeenLastCalledWith({ waitForNewest: true });
});
