// @vitest-environment node
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { GET } from './route';

const records = [
  // 2027-01-01 08:00 KST, still December in UTC
  { played_at: '2026-12-31T23:00:00+00:00', result: 'win', match_type: 'singles', court_name: 'A', cost: null },
  { played_at: '2026-12-31T14:00:00+00:00', result: 'loss', match_type: 'singles', court_name: 'A', cost: null },
];

vi.mock('@/lib/supabaseServer', () => ({
  createServerSupabaseClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'u1' } }, error: null }) },
    from: () => ({ select: () => ({ eq: () => ({ order: async () => ({ data: records, error: null }) }) }) }),
  }),
}));

const originalTz = process.env.TZ;
beforeAll(() => {
  process.env.TZ = 'UTC'; // the production container
});
afterAll(() => {
  if (originalTz === undefined) delete process.env.TZ;
  else process.env.TZ = originalTz;
});
afterEach(() => vi.useRealTimers());

describe('GET /api/records/stats monthly_activity', () => {
  it('groups matches by KST month on a UTC server', async () => {
    vi.useFakeTimers({ now: new Date('2026-12-31T23:30:00Z'), toFake: ['Date'] }); // 2027-01-01 08:30 KST
    const res = await GET(new NextRequest('http://localhost/api/records/stats'));
    const { stats } = await res.json();
    expect(stats.monthly_activity).toHaveLength(12);
    expect(stats.monthly_activity[0].month).toBe('2026-02');
    expect(stats.monthly_activity.slice(-2)).toEqual([
      { month: '2026-12', total: 1, wins: 0 },
      { month: '2027-01', total: 1, wins: 1 },
    ]);
  });
});
