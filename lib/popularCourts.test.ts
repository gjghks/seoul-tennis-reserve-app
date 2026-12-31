// @vitest-environment node
import { expect, it, vi } from 'vitest';

const row = (SVCID: string, PLACENM: string, SVCSTATNM: string) => ({ SVCID, PLACENM, SVCSTATNM, SVCNM: PLACENM, AREANM: '종로구', PAYATNM: '유료' });
vi.mock('@/lib/seoulApi', () => ({
  fetchTennisDataWithStatuses: async () => [
    row('a', '끝난테니스장', '접수종료'), row('b', '끝난테니스장', '접수종료'),
    row('c', '붐비는테니스장', '예약마감'), row('d', '붐비는테니스장', '접수중'), row('e', '붐비는테니스장', '접수종료'),
    row('f', '한가한테니스장', '접수중'),
    row('g', '목동테니스장 1면', '접수종료'), row('h', '목동테니스장 2면', '예약마감'),
    row('INDEP_EP001', '은평구민체육센터', '예약마감'),
  ],
}));
const empty = { from: () => ({ select: async () => ({ data: [], error: null }) }) };
vi.mock('@/lib/supabaseServer', () => ({ createAnonSupabaseClient: () => empty, createServiceRoleClient: () => empty }));

import { computePopularCourts } from './popularCourts';

it('does not call a facility competitive because its registration has ended', async () => {
  const ranked = await computePopularCourts();
  expect(ranked.find((c) => c.court_name === '붐비는테니스장')!.popularity_reasons).toEqual(['예약 경쟁 치열']);
  expect(ranked.find((c) => c.court_name === '끝난테니스장')!.popularity_reasons).not.toContain('예약 경쟁 치열');
});

it('counts every numbered court of a facility, not only the first', async () => {
  const ranked = await computePopularCourts();
  expect(ranked[0]).toMatchObject({ court_name: '목동테니스장', popularity_reasons: ['예약 경쟁 치열'] });
});

it('does not call an external court competitive because today is full', async () => {
  const ranked = await computePopularCourts();
  const external = ranked.find((c) => c.court_name === '은평구민체육센터')!;
  expect(external.popularity_reasons).toEqual(['공공 시설']);
  expect(external.score).toBeLessThan(ranked[0].score);
});
