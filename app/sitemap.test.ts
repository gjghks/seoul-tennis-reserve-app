import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const courts = Array.from({ length: 10 }, (_, i) => ({
  SVCID: `S${i + 1}`, AREANM: '중구', PLACENM: `테니스장${i + 1}`, SVCOPNENDDT: '2027-01-31',
}));
const fetchCourts = vi.fn();
let meta = { lastUpdatedAt: '', isStale: false, isPartial: false };

vi.mock('@/lib/seoulApi', () => ({
  fetchTennisAvailability: () => fetchCourts(),
  SNAPSHOT_MIN_SEOUL_COURTS: 10,
  getServedDataMeta: () => meta,
  INDEPENDENT_FALLBACK_IDS: new Set<string>(),
}));

const load = async () => (await import('./sitemap'));
const urls = async () => (await (await load()).default()).map((e) => e.url);

describe('sitemap', () => {
  beforeEach(() => {
    fetchCourts.mockReset().mockResolvedValue(courts);
    meta = { lastUpdatedAt: '', isStale: false, isPartial: false };
  });
  afterEach(() => vi.unstubAllEnvs());

  it('regenerates without a deploy so expired booking rounds drop out', async () => {
    const { revalidate } = (await load()) as { revalidate?: number };
    expect(revalidate).toBeGreaterThan(0);
    expect(revalidate).toBeLessThanOrEqual(7200);
  });

  it('lists live courts', async () => {
    expect(await urls()).toContain('https://seoul-tennis.com/jung-gu/S1');
  });

  // Next.js keeps serving the last good sitemap when regeneration throws.
  it.each([
    ['fallback data', () => { meta.isStale = true; }],
    ['a partial Seoul API response', () => { meta.isPartial = true; }],
    ['a nearly empty Seoul API response', () => {
      fetchCourts.mockResolvedValue([...courts.slice(0, 2), ...courts.map((c) => ({ ...c, SVCID: `INDEP_${c.SVCID}` }))]);
    }],
    ['a failed fetch', () => { fetchCourts.mockRejectedValue(new Error('down')); }],
  ])('refuses to replace the last good sitemap with %s', async (_name, arrange) => {
    arrange();
    await expect(urls()).rejects.toThrow();
  });

  it('uses fallback courts when that is all a build can get', async () => {
    vi.stubEnv('NEXT_PHASE', 'phase-production-build');
    meta.isStale = true;
    expect(await urls()).toContain('https://seoul-tennis.com/jung-gu/S1');
  });

  it('lists every guide page', async () => {
    expect(await urls()).toEqual(expect.arrayContaining([
      'https://seoul-tennis.com/tournaments', 'https://seoul-tennis.com/guide', 'https://seoul-tennis.com/guide/school-courts',
    ]));
  });

  it('still builds during a Seoul API outage', async () => {
    vi.stubEnv('NEXT_PHASE', 'phase-production-build');
    fetchCourts.mockRejectedValue(new Error('down'));
    expect(await urls()).toContain('https://seoul-tennis.com/today');
  });
});
