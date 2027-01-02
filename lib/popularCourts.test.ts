// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest';

const row = (SVCID: string, PLACENM: string, SVCSTATNM: string, PAYATNM = '유료') => ({ SVCID, PLACENM, SVCSTATNM, SVCNM: PLACENM, AREANM: '종로구', PAYATNM });
vi.mock('@/lib/seoulApi', () => ({
  fetchTennisDataWithStatuses: async () => [
    row('a', '끝난테니스장', '접수종료'), row('b', '끝난테니스장', '접수종료'),
    row('c', '붐비는테니스장', '예약마감'), row('d', '붐비는테니스장', '접수중'), row('e', '붐비는테니스장', '접수종료'),
    row('f', '한가한테니스장', '접수중'), row('f0', '한가한테니스장', '접수종료', '무료'),
    row('g', '목동테니스장 1면', '접수종료'), row('h', '목동테니스장 2면', '예약마감'),
    row('INDEP_EP001', '은평구민체육센터', '예약마감'),
  ],
}));
const db = vi.hoisted(() => ({ reviews: [] as object[], favorites: [] as object[] }));
const client = { from: (table: string) => ({ select: async () => ({ data: table === 'reviews' ? db.reviews : db.favorites, error: null }) }) };
vi.mock('@/lib/supabaseServer', () => ({ createAnonSupabaseClient: () => client, createServiceRoleClient: () => client }));

import { computePopularCourts } from './popularCourts';

afterEach(() => { db.reviews = []; db.favorites = []; });

it('does not call a facility competitive because its registration has ended', async () => {
  const ranked = await computePopularCourts();
  expect(ranked.find((c) => c.court_name === '붐비는테니스장')!.popularity_reasons).toEqual(['예약 경쟁 치열']);
  expect(ranked.find((c) => c.court_name === '끝난테니스장')!.popularity_reasons).not.toContain('예약 경쟁 치열');
});

it('does not call a facility free because of a row that has ended', async () => {
  const ranked = await computePopularCourts();
  expect(ranked.find((c) => c.court_name === '한가한테니스장')!.popularity_reasons).not.toContain('무료');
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

it('한 회원의 후기는 시설마다 하나만 센다', async () => {
  const review = (user_id: string, court_id: string, place_name: string, rating: number) =>
    ({ user_id, court_id, court_name: '목동', district: '종로구', place_name, rating });
  db.reviews = [
    review('u1', 'g', '목동테니스장 1면', 5), review('u1', 'h', '목동테니스장 2면', 5), review('u1', 'g', '지어낸 이름', 5),
    review('u2', 'h', '목동테니스장 2면', 3), review('u1', 'f', '한가한테니스장', 4),
  ];
  const ranked = await computePopularCourts();
  expect(ranked.find((c) => c.court_name === '목동테니스장')).toMatchObject({ review_count: 2, avg_rating: 4 });
  expect(ranked.find((c) => c.court_name === '한가한테니스장')).toMatchObject({ review_count: 1 });
});

it('없는 코트에 쓴 후기는 이름이 실제 코트와 같아도 세지 않고, 순위에도 나오지 않는다', async () => {
  const before = await computePopularCourts();
  db.reviews = ['한가한테니스장', '광고 코트'].flatMap((court_name) => Array.from({ length: 5 }, (_, i) =>
    ({ user_id: 'u1', court_id: `${court_name}${i}`, court_name, district: '종로구', place_name: `지어낸${i}`, rating: 5 })));
  expect(await computePopularCourts()).toEqual(before);
});

it('지난 회차에 쓴 후기는 같은 시설로 센다', async () => {
  db.reviews = [{ user_id: 'u1', court_id: '지난회차', court_name: '한가한', district: '종로구', place_name: '한가한테니스장', rating: 4 }];
  expect((await computePopularCourts()).find((c) => c.court_name === '한가한테니스장')).toMatchObject({ review_count: 1, avg_rating: 4 });
});

it('한 회원의 즐겨찾기도 시설마다 하나만 센다', async () => {
  const favorite = (user_id: string, svc_id: string) => ({ user_id, svc_id, district: '종로구', place_name: '한가한테니스장' });
  db.favorites = [favorite('u1', 'f'), favorite('u1', 'x1'), favorite('u1', 'x2'), favorite('u2', 'f')];
  expect((await computePopularCourts()).find((c) => c.court_name === '한가한테니스장')).toMatchObject({ favorite_count: 2 });
});
