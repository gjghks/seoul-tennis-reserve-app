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
});
