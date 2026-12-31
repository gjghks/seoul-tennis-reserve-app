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
});
