import { describe, expect, it } from 'vitest';
import { getIndependentCourts } from './independentCourts';
import { findEnrichment, getAllFacilities, getMapPOIName } from './facilityEnrichment';

// Regression cases from the 2026-09-29 25-district data audit.
describe('findEnrichment — 2026-09-29 audit fixes', () => {
  it('matches 서울에너지공사 목동 1면/2면 to its own 2-court record, not 목동테니스장 (18면)', () => {
    for (const placenm of ['서울에너지공사 목동 테니스장 1면', '서울에너지공사 목동 테니스장 2면']) {
      const e = findEnrichment(`${placenm} (공휴일) 08:00~18:00`, '양천구', placenm);
      expect(e?.facilityName).toBe('서울에너지공사 목동 테니스장');
      expect(e?.courtCount).toBe(2);
      expect(e?.manager).toBe('서울에너지공사');
    }
  });

  it('keeps 목동테니스장 on the 18-court record with its own map POI name', () => {
    const e = findEnrichment('목동테니스장', '양천구', '목동테니스장');
    expect(e?.courtCount).toBe(18);
    expect(getMapPOIName('목동테니스장', '양천구', '목동테니스장')).toBe('목동테니스장');
  });

  it('links 잠원한강테니스장 to the 한강공원 잠원지구 record', () => {
    const e = findEnrichment('잠원 한강공원 테니스장 1번 코트 평일', '서초구', '잠원한강테니스장');
    expect(e?.normalizedName).toBe('한강공원잠원지구');
  });

  // 미래한강본부 시설 안내(srchCd 9008·9009·9010)의 연면적/면수와 시설 안내
  it('shows the official area and surface of the 잠원·이촌·망원 한강공원 courts', () => {
    expect(findEnrichment('잠원 한강공원 테니스장 1번 코트 평일', '서초구', '잠원한강테니스장'))
      .toMatchObject({ area: 4000, courtCount: 6, surfaceCategory: 'clay', surfaceDisplay: '클레이 6면 (예약 운영 1~3번 3면)' });
    expect(findEnrichment('이촌 한강공원 테니스장', '용산구', '이촌 한강공원 테니스장')).toMatchObject({ area: 6954, courtCount: 8 });
    expect(findEnrichment('망원한강테니스장', '마포구', '망원한강테니스장')).toMatchObject({ area: 4000, courtCount: 6 });
  });

  it('resolves 응봉테니스장 variants to the 6-court 인조잔디 record, not 응봉공원(대현산배수지)', () => {
    for (const placenm of ['응봉테니스장', '응봉체육공원', '응봉야외체육시설']) {
      const e = findEnrichment(placenm, '성동구', placenm);
      expect(e?.normalizedName).toBe('응봉');
      expect(e?.courtCount).toBe(6);
      expect(e?.surfaceCategory).toBe('artificial_grass');
    }
    expect(findEnrichment('응봉공원 테니스장', '성동구', '응봉공원')?.normalizedName).toBe('응봉공원');
  });

  it('shows 내곡 as 8면 (하드 6 + 인조잔디 2) and 중랑천 제1 as 4면, matching their DTLCONT', () => {
    const naegok = findEnrichment('내곡동체육시설 테니스장', '서초구', '내곡동체육시설');
    expect(naegok?.courtCount).toBe(8);
    expect(naegok?.surfaceCategory).toBe('mixed');
    expect(naegok?.surfaces).toEqual([{ type: '하드코트', count: 6 }, { type: '인조잔디', count: 2 }]);
    const jn = findEnrichment('중랑천제1체육공원 테니스장', '동대문구', '중랑천제1체육공원');
    expect(jn?.courtCount).toBe(4);
    expect(jn?.area).toBe(3049);
  });

  it('shows 중랑물재생센터 as 인조잔디 after the 2027-01 resurfacing', () => {
    const e = findEnrichment('2027년 중랑물재생센터 테니스장 A', '성동구', '중랑물재생센터>테니스장');
    expect(e).toMatchObject({ surfaceCategory: 'artificial_grass', surfaceDisplay: '인조잔디', surfaces: [{ type: '인조잔디', count: null }] });
  });

  it('attaches the 공단-run 오금공원 테니스장 attributes (not the 오금동 51 정구장)', () => {
    const e = findEnrichment('오금공원 테니스장', '송파구', '오금공원');
    expect(e).toMatchObject({ address: '동남로 263 (오금공원)', manager: '송파구시설관리공단', surfaceCategory: 'unknown' });
  });

  it('uses each facility\'s own map POI name (명일, 광나루, 난우)', () => {
    expect(getMapPOIName('명일테니스장', '강동구', '명일테니스장')).toBe('명일테니스장');
    expect(getMapPOIName('광나루 한강공원 테니스장', '강동구', '광나루 한강공원 테니스장')).toBe('한강공원광나루지구 테니스장');
    expect(getMapPOIName('난우공원 테니스장 B코트 (평일주간)', '관악구', '난우공원 테니스장')).toBe('난우공원 테니스장');
  });

  it('maps both 어린이대공원 A/B코트 PLACENMs to the same single 3-court record', () => {
    const a = findEnrichment('어린이대공원 테니스장 A코트 - 평일 주간', '광진구', '테니스장 A코트');
    const b = findEnrichment('어린이대공원 테니스장 B코트 - 평일 주간', '광진구', '테니스장 B코트');
    expect(a).not.toBeNull();
    expect(a).toBe(b);
    expect(a?.courtCount).toBe(3);
  });

  it('has a record for every independent court, so the surface filter can find it', () => {
    const missing = getIndependentCourts().filter(c => !findEnrichment(c.SVCNM, c.AREANM, c.PLACENM)).map(c => c.SVCID);
    expect(missing).toEqual([]);
    expect(findEnrichment('용산어린이정원 테니스장', '용산구', '용산어린이정원 테니스장'))
      .toMatchObject({ courtCount: 6, surfaceCategory: 'mixed', surfaceDisplay: '하드코트 4면, 인조잔디 2면' });
    expect(findEnrichment('안양천 테니스장 (오금교 밑)', '양천구', '안양천 테니스장'))
      .toMatchObject({ courtCount: 3, surfaceCategory: 'hard', manager: '양천구청' });
    expect(findEnrichment('안양천 하드코트테니스장', '영등포구', '안양천 하드코트테니스장')?.courtCount).toBe(9);
  });

  // 서울물재생시설공단 시설 안내 (swr.or.kr C0200, C0207)
  it('shows the official surfaces of 서남 and no unpublished lighting figures for 마루공원', () => {
    expect(findEnrichment('서남물재생센터 테니스장 1번', '강서구', '서남물재생센터'))
      .toMatchObject({ surfaceCategory: 'mixed', surfaceDisplay: '인조잔디 10면 (실외 7·실내 3), 케미칼(하드) 4면' });
    expect(findEnrichment('마루공원 테니스장', '강남구', '마루공원')?.lighting).toEqual({ count: 0, lux: null });
  });

  it('hides the court area of 용마폭포공원, whose source figure is larger than the site', () => {
    expect(findEnrichment('용마폭포공원 테니스장', '중랑구', '용마폭포공원')?.area).toBe(0);
  });

  it('no map POI name points at a private academy', () => {
    const names = getAllFacilities().map(f => f.mapPOIName ?? '');
    expect(names.some(n => n.includes('테니스마스터'))).toBe(false);
  });
});
