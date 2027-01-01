// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let rows: { svc_id: string; status: string; updated_at: string }[];
vi.mock('@supabase/supabase-js', () => {
  const query = { select: () => query, like: () => query, gte: async () => ({ data: rows, error: null }) };
  return { createClient: () => ({ from: () => query }) };
});

import { applyScrapedStatuses } from './seoulApi';
import { getIndependentCourts } from './data/independentCourts';
import { getGroupStatusLabel } from './utils/courtStatus';

beforeEach(() => {
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'http://x');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'k');
  rows = ['INDEP_GN001', 'INDEP_EP001'].map((svc_id) => ({ svc_id, status: svc_id === 'INDEP_GN001' ? '외부예약' : '접수중', updated_at: '' }));
});
afterEach(() => vi.unstubAllEnvs());

const statusOn = async (now: string, id: string) =>
  (await applyScrapedStatuses(getIndependentCourts(new Date(now)))).find((c) => c.SVCID === id)?.SVCSTATNM;

it('keeps 휴장 on the day of a closure even after a scrape', async () => {
  expect(await statusOn('2027-01-02T03:00:00Z', 'INDEP_GN001')).toBe('휴장');
  expect(await statusOn('2027-01-03T03:00:00Z', 'INDEP_GN001')).toBe('외부예약');
});

it('still applies scraped statuses to courts that are open', async () => {
  const id = getIndependentCourts(new Date('2027-01-02T03:00:00Z')).find((c) => c.SVCSTATNM !== '휴장')!.SVCID;
  rows = [{ svc_id: id, status: '접수중', updated_at: '' }];
  expect(await statusOn('2027-01-02T03:00:00Z', id)).toBe('접수중');
});

it('labels a facility 휴장 only when every court there is closed', () => {
  const court = (SVCSTATNM: string) => ({ SVCID: 'INDEP_GN001', SVCSTATNM });
  expect(getGroupStatusLabel([court('휴장'), court('휴장')])).toBe('휴장');
  expect(getGroupStatusLabel([court('휴장'), court('외부예약')])).toBe('외부예약');
});
