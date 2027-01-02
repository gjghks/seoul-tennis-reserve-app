import { describe, expect, it } from 'vitest';
import type { SeoulService } from '@/lib/seoulApi';
import { pickSimilarCourts } from './similarCourts';

const court = (SVCID: string, AREANM: string, PLACENM: string, SVCSTATNM = '접수종료') =>
  ({ SVCID, AREANM, PLACENM, SVCSTATNM, SVCNM: `${PLACENM} ${SVCID}`, PAYATNM: '유료', V_MIN: '06:00', V_MAX: '22:00', DTLCONT: '<p>긴 본문</p>', IMGURL: 'x' }) as unknown as SeoulService;
const current = court('C', '중구', '장충');
const ids = (courts: SeoulService[]) => pickSimilarCourts(current, courts).map((c) => c.SVCID);

describe('pickSimilarCourts', () => {
  it('puts the same district first, then neighbours, open courts before closed ones', () => {
    expect(ids([
      court('1', '종로구', '삼청', '접수중'), court('2', '중구', '훈련원'), court('3', '중구', '남산', '접수중'), court('4', '종로구', '사직'),
    ])).toEqual(['3', '2', '1', '4']);
  });

  it('leaves out the same facility, far districts and repeated facilities, and stops at four', () => {
    expect(ids([
      current, court('1', '중구', '장충', '접수중'), court('2', '강서구', '마곡', '접수중'),
      court('3', '중구', 'A'), court('4', '중구', 'A', '접수중'), court('5', '중구', 'B'), court('6', '중구', 'C'), court('7', '중구', 'D'), court('8', '중구', 'E'),
    ])).toEqual(['4', '5', '6', '7']);
  });

  it('returns only the fields the cards show', () => {
    expect(pickSimilarCourts(current, [court('1', '중구', '훈련원')])).toEqual([
      { SVCID: '1', SVCNM: '훈련원 1', AREANM: '중구', PLACENM: '훈련원', SVCSTATNM: '접수종료', PAYATNM: '유료', V_MIN: '06:00', V_MAX: '22:00' },
    ]);
  });

  it('treats split names of one facility as the same facility, but not equal names in two districts', () => {
    const pick = (from: SeoulService, courts: SeoulService[]) => pickSimilarCourts(from, courts).map((c) => c.SVCID);
    const a = court('A', '광진구', '테니스장 A코트');
    const b = court('B', '광진구', '테니스장 B코트');
    expect(pick(a, [a, b, court('1', '광진구', '다른 곳')])).toEqual(['1']);
    expect(pick(court('1', '광진구', '다른 곳'), [a, b])).toEqual(['A']);
    expect(ids([court('2', '중구', '구민회관'), court('3', '종로구', '구민회관')])).toEqual(['2', '3']);
  });
});
