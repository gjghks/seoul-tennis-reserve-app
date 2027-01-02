import { describe, it, expect } from 'vitest';
import { getIndependentCourts, TEMPORARY_CLOSURE_STATUS } from './independentCourts';

const statusOf = (now: Date, id: string) => getIndependentCourts(now).find(c => c.SVCID === id)?.SVCSTATNM;

describe('getIndependentCourts temporary closures', () => {
  it('shows 방화(INDEP_GS002) as 휴장 only during 2026-10-12..11-08 (KST, inclusive)', () => {
    // 2026-10-11 23:59 KST
    expect(statusOf(new Date('2026-10-11T14:59:00Z'), 'INDEP_GS002')).toBe('외부예약');
    // 2026-10-12 00:00 KST
    expect(statusOf(new Date('2026-10-11T15:00:00Z'), 'INDEP_GS002')).toBe(TEMPORARY_CLOSURE_STATUS);
    // 2026-11-08 23:59 KST
    expect(statusOf(new Date('2026-11-08T14:59:00Z'), 'INDEP_GS002')).toBe(TEMPORARY_CLOSURE_STATUS);
    // 2026-11-09 00:00 KST
    expect(statusOf(new Date('2026-11-08T15:00:00Z'), 'INDEP_GS002')).toBe('외부예약');
  });

  it('does not touch other courts or mutate the static data', () => {
    const during = new Date('2026-10-20T03:00:00Z');
    getIndependentCourts(during);
    expect(statusOf(new Date('2026-09-29T03:00:00Z'), 'INDEP_GS002')).toBe('외부예약');
    const others = getIndependentCourts(during).filter(c => c.SVCID !== 'INDEP_GS002');
    expect(others.every(c => c.SVCSTATNM !== TEMPORARY_CLOSURE_STATUS)).toBe(true);
  });

  it('shows the closure notice up to the last day, then drops it', () => {
    const text = (now: string) => getIndependentCourts(new Date(now)).find(c => c.SVCID === 'INDEP_GS002')?.DTLCONT ?? '';
    // 휴장 전에는 상태는 그대로 두고 미리 안내한다.
    expect(text('2026-10-01T03:00:00Z')).toMatch(/^◎ 휴장 안내\r\n- 2026-10-12/);
    expect(text('2026-11-08T14:59:00Z')).toMatch(/^◎ 휴장 안내/); // 11-08 23:59 KST
    expect(text('2026-11-08T15:00:00Z')).toMatch(/^◎ 시설현황/); // 11-09 00:00 KST
    expect(text('2026-11-08T15:00:00Z')).not.toContain('전면 휴장');
  });
});

describe('강남 courts on 2027-01-02 (ice)', () => {
  it.each(['INDEP_GN001', 'INDEP_GN002', 'INDEP_GN003'])('%s is closed for that day only and says so the day before', (id) => {
    const text = (now: string) => getIndependentCourts(new Date(now)).find(c => c.SVCID === id)?.DTLCONT ?? '';
    expect(statusOf(new Date('2027-01-01T14:59:00Z'), id)).toBe('외부예약');
    expect(text('2027-01-01T14:59:00Z')).toMatch(/^◎ 휴장 안내\r\n- 2027-01-02/);
    expect(statusOf(new Date('2027-01-01T15:00:00Z'), id)).toBe(TEMPORARY_CLOSURE_STATUS);
    expect(statusOf(new Date('2027-01-02T15:00:00Z'), id)).toBe('외부예약');
    expect(text('2027-01-02T15:00:00Z')).toMatch(/^◎ 시설현황/);
  });
});

describe('curated court facts', () => {
  it('lists 용산어린이정원 as paid (since 2026-11-01)', () => {
    const court = getIndependentCourts().find(c => c.SVCID === 'INDEP_YS001');
    expect(court?.PAYATNM).toBe('유료');
    expect(court?.DTLCONT).toContain('18,000원');
    expect(court?.V_MAX).toBe('18:00');
  });

  it('shows the tennis draw schedule of 관악구민운동장, not the football one', () => {
    const text = getIndependentCourts().find(c => c.SVCID === 'INDEP_GA001')?.DTLCONT ?? '';
    expect(text).toContain('매월 1일 10시~15일 18시');
    expect(text).toContain('18일 10시 추첨');
    expect(text).not.toMatch(/19일|24일/);
  });

  it.each(['INDEP_SP003', 'INDEP_SP004', 'INDEP_SP005', 'INDEP_SP006'])('says only 송파구 residents can book %s', (id) => {
    const court = getIndependentCourts().find(c => c.SVCID === id);
    expect(court?.USETGTINFO).toBe('송파구민');
    expect(court?.SVCURL).toBe('https://spc.esongpa.or.kr');
    expect(court?.DTLCONT).toContain('매월 20일 10시부터 익월분 선착순');
    expect(court?.DTLCONT).toContain('예약자는 송파구민만 가능');
    expect(court?.DTLCONT).not.toMatch(/송파구민 우선|songpagongdan/);
  });

  it.each(['INDEP_GN001', 'INDEP_GN002', 'INDEP_GN003'])('does not promise a fixed first day for the 강남 application window: %s', (id) => {
    const text = getIndependentCourts().find(c => c.SVCID === id)?.DTLCONT ?? '';
    expect(text).toContain('매월 중순~25일 신청 (시작일은 달마다 다르니 공지 확인)');
    expect(text).not.toContain('19~25일');
  });

  it('tells who may book 우장산 when, and that the early hours are open to residents for free', () => {
    const text = getIndependentCourts().find(c => c.SVCID === 'INDEP_GS001')?.DTLCONT ?? '';
    expect(text).toContain('전월 3번째 금요일 선착순 (강서구민 13:00부터, 그 외 13:20부터)');
    expect(text).toContain('07:00~09:00 주민 무료 개방 (매일)');
  });

  it('shows 아차산 open until 23:00', () => {
    const court = getIndependentCourts().find(c => c.SVCNM.startsWith('아차산'));
    expect(court?.V_MAX).toBe('23:00');
    expect(court?.DTLCONT).toContain('06:00~23:00');
  });

  const textOf = (id: string) => getIndependentCourts(new Date('2027-03-02T03:00:00Z')).find(c => c.SVCID === id)?.DTLCONT ?? '';

  // 2027-01-01에 운영 기관의 공식 페이지·공지와 대조한 내용
  it.each([
    ['INDEP_JN001', '신정, 설/추석연휴, 공단 창립기념일(12.1) 휴장', null],
    ['INDEP_JN001', '샤워장은 2027-02-28까지 동절기 미운영', null],
    ['INDEP_JN002', '신정, 설/추석연휴, 공단 창립기념일(12.1) 휴장', null],
    ['INDEP_YD001', '하드코트 6면(A~F) + 인조잔디 3면(G~I)', '대관 5면'],
    ['INDEP_GN003', '온라인 선착순 (약관상 강남구 등록 스포츠클럽 우선)', '직장인'],
    ['INDEP_GN004', '주중 18,000원 / 주말 20,000원, 조명 포함 주중 34,000원 / 주말 36,000원', '8,000원/2시간'],
    ['INDEP_GN004', '(대치유수지.kr)', '대치유수지체육공원.kr'],
    ['INDEP_YC001', '예약일 기준 1주일 후 이용분까지', '이용일 기준'],
    ['INDEP_YC001', '신정, 설/추석 연휴, 노동절 휴장', null],
    ['INDEP_YC002', '양천구청 체육과 02-2620-3419', '3416'],
    ['INDEP_YC002', '주말 14:00~18:00은 1·2코트 주말리그·대회 운영', '무료강좌'],
    ['INDEP_SC002', '이용 전월 10일 오전 9시부터, 1인 1일 4시간까지 (한시적)', '2시간 제한'],
    ['INDEP_SP001', '19번 코트는 2026년 11월 1일부터 보수 완료 시까지 중단', null],
    ['INDEP_SP003', '주말·공휴일 5,200원', null],
    ['INDEP_DB002', '예약자 본인 참석 필수', null],
    ...['INDEP_YD001', 'INDEP_YD002'].flatMap((id): [string, string, string | null][] => [
      [id, '당일 사용분 환불 불가', null],
      [id, '이용 시간이 지난 뒤 환불 신청하면 전액 환불, 이용 시간 전에 취소하면 10% 공제', '우천: 전액 환불'],
    ]),
    ...['INDEP_NW001', 'INDEP_NW002', 'INDEP_NW003', 'INDEP_NW004'].flatMap((id): [string, string, string | null][] => [
      [id, '주말·공휴일: 5,200원\r\n', '5,200원 + 조명료'],
      [id, '조명을 켜는 시간대만 1시간 3,000원 추가', null],
    ]),
    ['INDEP_SD001', '2코트는 평일 중 수요일과 주말에만 대관 신청 가능 (월·화·목·금 불가)', null],
  ])('%s: %s', (id, expected, removed) => {
    expect(textOf(id)).toContain(expected);
    if (removed) expect(textOf(id)).not.toContain(removed);
  });

  it.each(['INDEP_SP003', 'INDEP_SP004', 'INDEP_SP005', 'INDEP_SP006'])('tells the closing days of %s', (id) => {
    expect(textOf(id)).toContain('신정, 설/추석 연휴 휴관');
  });

  it('calls the office that answers for 안양천 신정교 (양천구)', () => {
    expect(getIndependentCourts().find(c => c.SVCID === 'INDEP_YC002')?.TELNO).toBe('02-2620-3419');
  });
});
