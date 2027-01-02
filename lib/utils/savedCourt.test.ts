import { describe, expect, it } from 'vitest';
import type { SeoulService } from '@/lib/seoulApi';
import { alertCovers, courtLine, isNewRound, resolveSavedCourt, sameCourt } from './savedCourt';

const court = (SVCID: string, SVCNM: string, extra: Partial<SeoulService> = {}) =>
  ({ SVCID, SVCNM, AREANM: '구로구', PLACENM: '신도림테니스장', SVCSTATNM: '예약마감', RCPTBGNDT: '2026-11-25 07:00:00.0', RCPTENDDT: '2026-12-31 18:00:00.0', ...extra }) as SeoulService;
const saved = { svcId: 'JUL', name: '신도림테니스장 07월 평일 B코트 야간 접수(19시~21시 ) ', district: '구로구', place: '신도림테니스장' };
const decB = court('DEC-B', '신도림테니스장 12월 평일 B코트 야간 접수(19시~21시 ) ');
const decC = court('DEC-C', '신도림테니스장 12월 평일 C코트 야간 접수(19시~21시 ) ', { SVCSTATNM: '접수중' });

describe('courtLine', () => {
  it.each([
    ['9/16~9/30장충테니스장 7번코트(주말 및 공휴일)', '1/1~1/15장충테니스장 7번코트(주말 및 공휴일)'],
    ['2/16~/28 장충테니스장 7번코트(평일주간)', '12/16~12/31  장충테니스장 7번코트(평일주간)'],
    ['7월계남테니스실내C코트(평일야간/주말)', '1월계남테니스실내C코트(평일야간/주말)'],
    ['가좌테니스장 평일 주간 B코트 9월16일~30일', '가좌테니스장 평일 주간 B코트 1월1일~15일'],
    ['보라매테니스장 2번코트 평일주간 (12/31까지만)', '보라매테니스장 2번코트 평일 주간'],
    ['12월 월드컵공원 테니스장 A면 (평일주간) 이용 - 예약 11월16일(월) 13시', '1월 월드컵공원 테니스장 A면 (평일주간) 이용 - 예약 12월15일(화) 13시'],
    ['27년_1. 동작테니스장 / 평일 / 낮 8시~18시  / 1번코트', '28년_동작테니스장 / 평일 / 낮 8시~18시 / 1번코트'],
    ['2026년 중랑물재생센터 테니스장 A', '2027년 중랑물재생센터 테니스장 A'],
    ['서남센터 테니스장1번(방화1동amp;amp;middot;3동)', '서남센터 테니스장1번(방화1동·3동)'],
  ])('ignores the dates of a round: %s', (a, b) => expect(courtLine(a)).toBe(courtLine(b)));

  it.each([
    ['1월_월곡테니스장 1번 코트(평일)', '1월_월곡테니스장 2번 코트(평일)'],
    ['1월_월곡테니스장 1번 코트(평일)', '1월_월곡테니스장 1번 코트(휴일)'],
    ['신도림 12월 B코트 주간 접수(07시~09시)', '신도림 12월 B코트 주간 접수(09시~17시)'],
  ])('keeps different courts and times apart: %s', (a, b) => expect(courtLine(a)).not.toBe(courtLine(b)));
});

describe('resolveSavedCourt', () => {
  it('follows the same court into the next round, not another court that happens to be open', () => {
    expect(resolveSavedCourt(saved, [decC, decB])).toEqual({ court: decB, match: 'court' });
  });
  it('prefers an open round, then the latest, over the saved one that has closed', () => {
    const old = court('JUL', saved.name, { RCPTBGNDT: '2026-06-25 07:00:00.0' });
    const jan = court('JAN-B', '신도림테니스장 1월 평일 B코트 야간 접수(19시~21시 )', { RCPTBGNDT: '2026-12-25 07:00:00.0' });
    expect(resolveSavedCourt(saved, [old, decB, jan])?.court.SVCID).toBe('JAN-B');
    expect(resolveSavedCourt(saved, [old, { ...decB, SVCSTATNM: '접수중' }, jan])?.court.SVCID).toBe('DEC-B');
  });
  it('falls back to the facility when that court is gone', () => {
    expect(resolveSavedCourt(saved, [decC])).toEqual({ court: decC, match: 'facility' });
  });
  it('leaves a renamed booking behind when only its ended rounds are still listed', () => {
    const night = { ...saved, name: '삼청테니스장 코트이용(야간)' };
    const ended = court('AUG', '삼청테니스장 코트이용(야간)', { SVCSTATNM: '접수종료' });
    const renamed = court('JAN', '삼청테니스장 코트이용(주중야간) 19:00~21:00');
    expect(resolveSavedCourt(night, [ended, renamed])).toEqual({ court: renamed, match: 'facility' });
    expect(resolveSavedCourt(night, [ended])?.match).toBe('court');
  });
  it('never crosses into another facility, and without a place only the exact id counts', () => {
    const other = { ...decB, PLACENM: '다른테니스장' };
    expect(resolveSavedCourt(saved, [other])).toBeNull();
    expect(resolveSavedCourt({ ...saved, place: null }, [decB])).toBeNull();
    expect(sameCourt({ ...saved, place: null, svcId: 'DEC-B' }, decB)).toBe(true);
  });
});

describe('alerts', () => {
  const now = new Date('2026-12-25T08:00:00+09:00');
  it('treats only an unseen, open, recently opened round as new', () => {
    const jan = court('JAN', 'x', { SVCSTATNM: '접수중', RCPTBGNDT: '2026-12-25 07:00:00.0' });
    const seen = new Map([['DEC-B', '예약마감']]);
    expect(isNewRound(jan, seen, now)).toBe(true);
    expect(isNewRound(jan, new Map(), now)).toBe(false);
    expect(isNewRound(jan, new Map([['JAN', '접수중']]), now)).toBe(false);
    expect(isNewRound(jan, new Map([['JAN', '안내중']]), now)).toBe(true);
    expect(isNewRound({ ...jan, SVCSTATNM: '예약마감' }, seen, now)).toBe(false);
    expect(isNewRound({ ...jan, RCPTBGNDT: '2026-05-15 00:00:00.0' }, seen, now)).toBe(false);
    expect(isNewRound({ ...jan, RCPTBGNDT: '' }, seen, now)).toBe(false);
  });
  it('covers the same court, and another court only for a new round once the saved one is gone', () => {
    expect(alertCovers(saved, decB, [decB, decC], false)).toBe(true);
    expect(alertCovers(saved, decC, [decB, decC], true)).toBe(false);
    expect(alertCovers(saved, decC, [decC], true)).toBe(true);
    expect(alertCovers(saved, decC, [decC], false)).toBe(false);
  });
  it('notifies about a renamed booking even while the previous round is still listed', () => {
    const outdoor = { ...saved, name: '12월계남테니스야외코트(주말 08시~18시)' };
    const dec = court('D', outdoor.name);
    const jan = court('J', '1월계남테니스야외코트(평일 06시~08시,주말 08시~18시)', { SVCSTATNM: '접수중', RCPTBGNDT: '2026-12-25 10:00:00.0', RCPTENDDT: '2027-01-31 18:00:00.0' });
    expect(alertCovers(outdoor, jan, [dec, jan], true)).toBe(true);
  });
  it('같은 회차의 다른 코트는 접수 종료일이 달라도 알리지 않는다', () => {
    const mine = { ...saved, name: '12월_월곡테니스장 1번 코트(주말)' };
    const own = court('J1', '1월_월곡테니스장 1번 코트(주말)', { RCPTBGNDT: '2026-12-25 10:00:00.0', RCPTENDDT: '2027-01-30 18:00:00.0' });
    const other = court('J2', '1월_월곡테니스장 2번 코트(평일)', { SVCSTATNM: '접수중', RCPTBGNDT: '2026-12-25 12:00:00.0', RCPTENDDT: '2027-01-31 18:00:00.0' });
    expect(alertCovers(mine, other, [own, other], true)).toBe(false);
  });
});
