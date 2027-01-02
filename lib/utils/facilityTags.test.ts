import { describe, expect, it } from 'vitest';
import type { SeoulService } from '@/lib/seoulApi';
import { extractFacilityTags } from './facilityTags';

const labels = (DTLCONT: string) =>
  extractFacilityTags({ SVCNM: '', PLACENM: '', AREANM: '', PAYATNM: '', V_MAX: '', DTLCONT } as SeoulService).map((tag) => tag.label);

describe('extractFacilityTags — 공식 안내문', () => {
  it('없다고 적힌 시설은 표시하지 않는다', () => {
    expect(labels('- 주차장이 없으니 가급적 대중교통을 이용하여 주시기 바랍니다.')).toEqual([]);
    expect(labels('샤워실은 없습니다.')).toEqual([]);
    expect(labels('주차장 이용 가능')).toEqual(['주차']);
  });

  it('예약이 열리는 횟수와 제재 기준은 예약 한도로 보지 않는다', () => {
    expect(labels('[예약 안내] 예약 오픈: 매월 2회 오픈 일시: 매월 말일 09:00 / 매월 15일 09:00')).toEqual([]);
    expect(labels('직권취소가 반복되는 경우 해당 월 3회 이상 시 다음 달 1개월 예약 이용 정지')).toEqual([]);
    expect(labels('코트 정비는 월 1회 진행합니다.')).toEqual([]);
  });

  it('예약 한도는 계속 표시한다', () => {
    expect(labels('1회 1시간 최대 2시간 사용, 월 2회 예약 가능')).toEqual(['월 2회']);
    expect(labels('동일인 월 1회만 사용 가능')).toEqual(['월 1회']);
    expect(labels('1인당 예약 가능횟수는 1회 최대 4시간, 월 2회입니다.')).toEqual(['월 2회']);
    expect(labels('예약 오픈: 매월 2회 오픈. 이용자는 월 15회까지 예약이 가능합니다.')).toEqual(['월 15회']);
  });
});
