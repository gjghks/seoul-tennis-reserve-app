import { expect, it } from 'vitest';
import type { SeoulService } from '@/lib/seoulApi';
import { facilityTitle, recordFacilityFinder } from './recordFacility';

const court = (SVCID: string, AREANM: string, PLACENM: string, SVCNM: string) => ({ SVCID, AREANM, PLACENM, SVCNM }) as SeoulService;
const record = (court_name: string, district: string | null, court_id: string | null = null) => ({ court_name, district, court_id });

it.each([
  ['신도림테니스장 1월 평일 B코트 주간 접수(09시~17시 ) ', '신도림테니스장'],
  ['(주말, 공휴일) 보라매테니스장 1번코트 ', '보라매테니스장'],
  ['1/1~1/15 장충테니스장2번코트(평일야간)', '장충테니스장'],
  ['12월 월드컵공원 테니스장 A면 (주말) 이용 - 예약 11월16일(월) 13시', '월드컵공원 테니스장'],
  ['27년_1. 동작테니스장 / 평일 / 낮 8시~18시  / 1번코트', '동작테니스장'],
  ['27년 동작테니스장 / 평일 / 새벽할증 (6시~9시)  / 5번코트', '동작테니스장'],
  ['가좌테니스장 주말 및 공휴일 야간 B코트 1월1일~15일', '가좌테니스장'],
  ['어린이대공원 테니스장 A코트 - 토/공휴일 야간', '어린이대공원 테니스장'],
  ['(일)독산테니스장-1번코트', '독산테니스장'],
  ['한남테니스장 2번코트 금요일 야간 및 일요일 ', '한남테니스장'],
  ['서울에너지공사 목동 테니스장 1면 (공휴일) 08:00~18:00', '서울에너지공사 목동 테니스장'],
  ['서울숲 테니스장 평일 2027년', '서울숲 테니스장'],
  ['창골테니스장 (초안산근린공원)', '창골테니스장 (초안산근린공원)'],
  ['1번 코트', '1번 코트'],
])('예약명 %s에서 시설 이름만 남긴다', (name, expected) => expect(facilityTitle(name)).toBe(expected));

it.each([
  ['올림픽공원 실내테니스장', '올림픽공원 테니스장'],
  ['7단지 테니스장', '9단지 테니스장'],
  ['중앙로 1번길 코트', '중앙로 2번길 코트'],
  ['구립테니스장 (중랑천)', '구립테니스장 (중랑IC)'],
])('다른 시설은 합치지 않는다: %s / %s', (a, b) => {
  const find = recordFacilityFinder([]);
  expect(find(record(a, '송파구')).key).not.toBe(find(record(b, '송파구')).key);
});

it('같은 이름이라도 구가 다르면 다른 시설이다', () => {
  const find = recordFacilityFinder([]);
  expect(find(record('구립테니스장', '강서구')).key).not.toBe(find(record('구립테니스장', '중랑구')).key);
});

it('목록에 있는 코트는 시설로 찾고, 지난 회차는 같은 이름의 시설로 찾는다', () => {
  const find = recordFacilityFinder([
    court('IN', '구로구', '계남근린공원', '1월계남테니스실내A코트(평일주간)'),
    court('OUT', '구로구', '계남근린공원', '1월계남테니스야외코트(평일 08시~18시)'),
    court('FOREST', '성동구', '서울숲>서울숲 테니스장 테스트', '서울숲 테니스장 평일 2027년'),
    court('JN', '성동구', '중랑물재생센터>테니스장', '2027년 중랑물재생센터 테니스장 A'),
  ]);
  const indoor = find(record('1월계남테니스실내A코트(평일주간)', '구로구', 'IN'));
  expect(indoor.name).toBe('계남근린공원');
  expect(find(record('7월계남테니스야외코트(평일 08시~18시)', '구로구', 'GONE'))).toEqual(indoor);
  expect(find(record('x', '성동구', 'FOREST')).name).toBe('서울숲 테니스장');
  expect(find(record('x', '성동구', 'JN')).name).toBe('중랑물재생센터 테니스장');
});

it('이름만으로 시설이 하나로 정해지지 않으면 예약명 그대로 따로 센다', () => {
  const find = recordFacilityFinder([
    court('A', '중구', '남쪽공원', '구민테니스장 1번코트'),
    court('B', '중구', '북쪽공원', '구민테니스장 2번코트'),
  ]);
  expect(find(record('구민테니스장 1번코트', '중구', 'A')).name).toBe('남쪽공원');
  expect(find(record('구민테니스장 1번코트', '중구')).key).not.toBe(find(record('구민테니스장 2번코트', '중구')).key);
});
