import { beforeEach, expect, it, vi } from 'vitest';

const { scrape, upsert } = vi.hoisted(() => ({ scrape: vi.fn(), upsert: vi.fn() }));
vi.mock('@/lib/cronAuth', () => ({ verifyCronSecret: () => true }));
vi.mock('@/lib/supabaseServer', () => ({ createServiceRoleClient: () => ({ from: () => ({ upsert }) }) }));
vi.mock('@/lib/scrapers/jungrangScraper', () => ({ SCRAPE_TARGETS: [], scrapeJungrangCourt: vi.fn() }));
vi.mock('@/lib/scrapers/fmcsScraper', () => ({
  FMCS_SCRAPE_TARGETS: [{ svcId: 'INDEP_EP001', district: '은평구' }, { svcId: 'INDEP_DD002', district: '동대문구' }],
  scrapeFmcsCourt: scrape,
}));
import { GET } from './route';

const ok = (svcId: string) => ({ svcId, status: '접수중', availableSlots: 1, totalSlots: 1, scrapedAt: '2026-12-30T00:00:00Z' });
const run = async () => (await GET(new Request('http://x'))).json();
const log = vi.spyOn(console, 'log').mockImplementation(() => {});

beforeEach(() => { upsert.mockReset().mockResolvedValue({ error: null }); log.mockClear(); });

it('reports a facility that fell back to 외부예약 as failed, and still stores the safe status', async () => {
  scrape.mockImplementation(async ({ svcId }) => (svcId === 'INDEP_EP001' ? { ...ok(svcId), status: '외부예약', failed: true } : ok(svcId)));
  expect(await run()).toMatchObject({ scrapedCount: 1, failedCount: 1, errors: [{ svcId: 'INDEP_EP001' }] });
  expect(upsert.mock.calls[0][0].map((r: { svc_id: string; status: string }) => [r.svc_id, r.status])).toEqual([['INDEP_EP001', '외부예약'], ['INDEP_DD002', '접수중']]);
  expect(log).toHaveBeenCalledWith('[scrape-external] failed: INDEP_EP001');
});

it('logs one ok line for the health check when everything worked', async () => {
  scrape.mockImplementation(async ({ svcId }) => ok(svcId));
  expect(await run()).toMatchObject({ scrapedCount: 2, failedCount: 0 });
  expect(log).toHaveBeenCalledWith('[scrape-external] ok');
});

it('stores the open days, and null when they are unknown', async () => {
  scrape.mockImplementation(async ({ svcId }) => ({ ...ok(svcId), openDates: svcId === 'INDEP_EP001' ? ['2027-01-04'] : null }));
  await run();
  expect(upsert.mock.calls[0][0].map((r: Record<string, unknown>) => [r.open_dates, r.open_dates_at]))
    .toEqual([[['2027-01-04'], '2026-12-30T00:00:00Z'], [null, '2026-12-30T00:00:00Z']]);
});
