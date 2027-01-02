import { describe, expect, it } from 'vitest';
import { getQueryFeatures, rankCourtsByQuery } from './courtSearch';

interface MockCourt {
  SVCID: string;
  SVCNM: string;
  PLACENM: string;
  AREANM: string;
  SVCSTATNM: string;
}

const COURTS: MockCourt[] = [
  {
    SVCID: '1',
    SVCNM: '강남테니스장',
    PLACENM: '강남공원',
    AREANM: '강남구',
    SVCSTATNM: '접수중',
  },
  {
    SVCID: '2',
    SVCNM: '잠실테니스코트',
    PLACENM: '잠실종합운동장',
    AREANM: '송파구',
    SVCSTATNM: '예약마감',
  },
  {
    SVCID: '3',
    SVCNM: '강동실내코트',
    PLACENM: '강동체육관',
    AREANM: '강동구',
    SVCSTATNM: '접수중',
  },
];

describe('courtSearch utilities', () => {
  it('extracts query features for choseong input', () => {
    const features = getQueryFeatures('ㄱㄷ');

    expect(features.isChoseongOnly).toBe(true);
    expect(features.scriptType).toBe('hangul');
    expect(features.lengthBucket).toBe('2-3');
  });

  it('ranks exact/prefix matches above loose matches', () => {
    const ranked = rankCourtsByQuery(COURTS, '강남', { includeDistrict: true });

    expect(ranked[0]?.SVCID).toBe('1');
  });

  it('supports choseong matching', () => {
    const ranked = rankCourtsByQuery(COURTS, 'ㄱㄷ', { includeDistrict: true });

    expect(ranked.some((court) => court.SVCID === '3')).toBe(true);
  });

  it('finds nothing when nothing matches, even if courts are open', () => {
    expect(rankCourtsByQuery(COURTS, 'zzzz')).toEqual([]);
    expect(rankCourtsByQuery(COURTS, '잠실').map((court) => court.SVCID)).toEqual(['2']);
  });

  it('keeps finding a court while the next syllable is being typed', () => {
    const courts = [{ SVCID: '4', SVCNM: '수락산 스포츠타운', PLACENM: '', AREANM: '노원구', SVCSTATNM: '예약마감' }];
    for (const query of ['수', '수라', '수락', '수띿', '수락사', '수락산']) {
      expect(rankCourtsByQuery(courts, query), query).toHaveLength(1);
    }
  });

  describe('여러 단어로 찾기', () => {
    const court = (SVCID: string, SVCNM: string, PLACENM: string, AREANM: string) => ({ SVCID, SVCNM, PLACENM, AREANM, SVCSTATNM: '접수중' });
    const courts = [
      court('ttukseom', '뚝섬 한강공원 테니스장 1번 코트 평일', '뚝섬한강테니스장', '광진구'),
      court('maru', '마루공원 테니스장 1면', '마루공원', '강남구'),
      court('mangwon', '망원나들목 테니스장 주말', '망원나들목 테니스장', '마포구'),
      court('boramaeNight', '보라매공원 테니스장 야간', '보라매공원', '동작구'),
      court('boramaeDay', '보라매공원 테니스장 주간', '보라매공원', '동작구'),
      court('jangchung', '장충테니스장 2번 코트', '장충테니스장', '중구'),
    ];
    const ids = (query: string, options = {}) => rankCourtsByQuery(courts, query, options).map((c) => c.SVCID);

    it('모든 단어가 이름, 장소, 자치구 어딘가에 있으면 찾는다', () => {
      expect(ids('뚝섬 테니스장')).toEqual(['ttukseom']);
      expect(ids('강남구 마루공원')).toEqual(['maru']);
      expect(ids('마포 망원')).toEqual(['mangwon']);
      expect(ids('보라매 야간')).toEqual(['boramaeNight']);
    });

    it('테니스장, 코트 같은 말만 맞는 코트는 나오지 않는다', () => {
      expect(ids('부산 테니스장')).toEqual([]);
      expect(ids('zzzz 테니스 코트')).toEqual([]);
      expect(ids('강남구 보라매')).toEqual([]);
    });

    it('테니스장이나 코트를 붙여 써도 찾는다', () => {
      expect(ids('뚝섬테니스장')).toEqual(['ttukseom']);
      expect(ids('마루공원코트')).toEqual(['maru']);
      expect(ids('보라매테니스장 야간')).toEqual(['boramaeNight']);
      // 그대로 찾아지면 넓히지 않는다
      expect(ids('장충테니스장')).toEqual(['jangchung']);
      expect(ids('부산테니스장')).toEqual([]);
      expect(ids('zzzz코트')).toEqual([]);
    });

    it('자치구를 빼고 찾을 때는 자치구와 맞추지 않는다', () => {
      expect(ids('강남구 마루공원', { includeDistrict: false })).toEqual([]);
    });

    it('검색어가 그대로 이어져 나오는 코트가 먼저다', () => {
      const list = [
        court('words', '잠원 한강공원 테니스장 잠원', '잠원 한강 테니스장', '잠원 테니스'),
        court('whole', '서초 잠원 테니스장', '', '서초구'),
      ];
      expect(rankCourtsByQuery(list, '잠원 테니스장').map((c) => c.SVCID)).toEqual(['whole', 'words']);
    });
  });

  it('applies result limit', () => {
    const ranked = rankCourtsByQuery(COURTS, '강', { limit: 1, includeDistrict: true });

    expect(ranked).toHaveLength(1);
  });
});
