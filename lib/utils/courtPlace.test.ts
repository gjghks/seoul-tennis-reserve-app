import { describe, expect, it } from 'vitest';
import { getIndependentCourts } from '@/lib/data/independentCourts';
import { courtPlaceLabel, isOutdoorCourt } from './courtPlace';

describe('courtPlaceLabel', () => {
  it.each([
    ['장충테니스장', '장충테니스장'],
    ['용산어린이정원 테니스장', '용산어린이정원 테니스장'],
    ['마루공원', '마루공원 테니스장'],
    ['중랑물재생센터>테니스장', '중랑물재생센터 테니스장'],
    ['서울물재생시설공단>탄천물재생센터', '탄천물재생센터 테니스장'],
    ['서울숲>서울숲 테니스장 테스트', '서울숲 테니스장 테스트'],
    ['테니스장 B코트', '테니스장 B코트'],
    ['', '테니스장'],
  ])('%s → %s', (place, label) => {
    expect(courtPlaceLabel(place)).toBe(label);
  });
});

describe('isOutdoorCourt', () => {
  const courts = getIndependentCourts();
  it.each([
    ['INDEP_SC003', true], // 실내 3면 + 실외 8면
    ['INDEP_YC001', true], // 실외 15면 + 실내 3면
    ['INDEP_DB001', true], // 실내 3면 + 실외 5면
    ['INDEP_SP001', true],
    ['INDEP_SP002', false], // 올림픽공원 실내테니스장
  ])('%s → %s', (id, outdoor) => {
    expect(isOutdoorCourt(courts.find((court) => court.SVCID === id)!)).toBe(outdoor);
  });

  it('이름이나 안내문에 실내만 있으면 실내 코트로 본다', () => {
    expect(isOutdoorCourt({ SVCNM: '1월계남테니스실내A코트(평일주간)', PLACENM: '계남근린공원', DTLCONT: '실외 코트 별도' })).toBe(false);
    const gyenam = '코트사용 안내 구분 야외 실내A 실내B 실내C 코트종류 인조잔디 하드 하드 하드';
    expect(isOutdoorCourt({ SVCNM: '1월계남테니스야외코트(평일주간)', PLACENM: '계남근린공원', DTLCONT: gyenam })).toBe(true);
    expect(isOutdoorCourt({ SVCNM: '1월계남테니스실내A코트(평일주간)', PLACENM: '계남근린공원', DTLCONT: gyenam })).toBe(false);
    expect(isOutdoorCourt({ SVCNM: '가 코트', PLACENM: '가', DTLCONT: '실내 하드코트 2면' })).toBe(false);
  });
});
