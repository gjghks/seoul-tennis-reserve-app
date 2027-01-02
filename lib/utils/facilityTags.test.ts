import { describe, expect, it } from 'vitest';
import type { SeoulService } from '@/lib/seoulApi';
import { getIndependentCourts } from '@/lib/data/independentCourts';
import { extractFacilityTags } from './facilityTags';

const labels = (DTLCONT: string) =>
  extractFacilityTags({ SVCNM: '', PLACENM: '', AREANM: '', PAYATNM: '', V_MAX: '', DTLCONT } as SeoulService).map((tag) => tag.label);

describe('extractFacilityTags — 공식 안내문', () => {
  it('없다고 적힌 시설은 표시하지 않는다', () => {
    expect(labels('- 주차장이 없으니 가급적 대중교통을 이용하여 주시기 바랍니다.')).toEqual([]);
    expect(labels('샤워실은 없습니다.')).toEqual([]);
    expect(labels('주차장 이용 가능')).toEqual(['주차']);
  });

  it('별도 주차장이 없는 곳에는 주차를 표시하지 않는다', () => {
    expect(labels('◎ 주차 - 별도 주차장 없음 (대중교통·도보 이용)')).toEqual([]);
    expect(labels('○ 주차안내 - 주차시 차량에 반드시 연락 가능한 전화번호를 기재해 주시기 바라며, 예약당일취소 불가합니다. *주차장이 협소하니 대중교통 이용 바랍니다.')).toEqual(['주차']);
    expect(labels('각 코트당 최대 2대까지만 주차 가능합니다. 관리동 앞, 레슨코트 구역 주차금지. 대기주차 불가능')).toEqual(['주차']);
  });

  it('예약이 열리는 횟수와 제재 기준은 예약 한도로 보지 않는다', () => {
    expect(labels('[예약 안내] 예약 오픈: 매월 2회 오픈 일시: 매월 말일 09:00 / 매월 15일 09:00')).toEqual([]);
    expect(labels('직권취소가 반복되는 경우 해당 월 3회 이상 시 다음 달 1개월 예약 이용 정지')).toEqual([]);
    expect(labels('취소 페널티: 이용월 2회 취소 시 1개월 이용 제한')).toEqual([]);
    expect(labels('코트 정비는 월 1회 진행합니다.')).toEqual([]);
  });

  it('예약 한도는 계속 표시한다', () => {
    expect(labels('1회 1시간 최대 2시간 사용, 월 2회 예약 가능')).toEqual(['월 2회']);
    expect(labels('동일인 월 1회만 사용 가능')).toEqual(['월 1회']);
    expect(labels('1인당 예약 가능횟수는 1회 최대 4시간, 월 2회입니다.')).toEqual(['월 2회']);
    expect(labels('예약 오픈: 매월 2회 오픈. 이용자는 월 15회까지 예약이 가능합니다.')).toEqual(['월 15회']);
  });
});

describe('extractFacilityTags — 시설 정보', () => {
  const tagsOf = (court: Partial<SeoulService>) => extractFacilityTags(court as SeoulService).map((tag) => tag.label);
  const independent = (id: string) => tagsOf(getIndependentCourts().find((court) => court.SVCID === id)!);
  const gyenam = { PLACENM: '계남근린공원', AREANM: '구로구', DTLCONT: '구분 야외 실내A 실내B 실내C 코트종류 인조잔디 하드 하드 하드' };

  it('바닥이 여러 가지면 모두 표시한다', () => {
    expect(tagsOf({ SVCNM: '서남물재생센터 테니스장 1번', PLACENM: '서남물재생센터', AREANM: '강서구' })).toEqual(['14면', '인조잔디·하드코트']);
  });

  it('안내문에 예약하는 코트의 바닥만 적혀 있으면 그 바닥만 표시한다', () => {
    expect(tagsOf({ SVCNM: '삼청테니스장 코트이용(평일)', PLACENM: '삼청테니스장', AREANM: '종로구', DTLCONT: '코 트 : 클레이코트 1면 대 상 : 누구나' })).toEqual(['6면', '클레이']);
    expect(independent('INDEP_YS001')).toContain('하드코트·인조잔디');
  });

  it('계남은 실내와 야외 코트의 바닥을 구분한다', () => {
    expect(tagsOf({ ...gyenam, SVCNM: '1월계남테니스실내A코트(평일주간)' })).toEqual(['4면', '하드코트', '실내']);
    expect(tagsOf({ ...gyenam, SVCNM: '1월계남테니스야외코트(평일주간)' })).toEqual(['4면', '인조잔디']);
  });

  it.each(['INDEP_DB001', 'INDEP_SC003', 'INDEP_YC001'])('실내와 실외가 함께 있는 곳은 둘 다 알린다: %s', (id) => {
    expect(independent(id)).toContain('실내·실외');
    expect(independent(id)).not.toContain('실내');
  });

  it.each(['INDEP_EP002', 'INDEP_EP003'])('주차장이 없는 %s에는 주차를 표시하지 않는다', (id) => {
    expect(independent(id)).not.toContain('주차');
  });

  it('면목의 취소 제재 기준을 예약 한도로 표시하지 않는다', () => {
    expect(independent('INDEP_JN003').join()).not.toContain('월 2회');
  });
});
