import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  formatKST,
  getKSTComponents,
  getKSTDateString,
  getRecentKSTMonths,
  parseKST,
  toDateTimeLocalValue,
  toKSTRangeBound,
} from './date';
import { formatPlayedAt, formatPlayedTime } from './utils/tennis';
import { detectSeasonByDate } from './utils/season';
import { APPEARANCE_INIT_SCRIPT } from './utils/appearanceInitScript';

const originalTz = process.env.TZ;
afterAll(() => {
  if (originalTz === undefined) delete process.env.TZ;
  else process.env.TZ = originalTz;
});
afterEach(() => vi.useRealTimers());

describe.each(['Asia/Seoul', 'UTC', 'America/New_York'])('KST helpers on a %s device', (tz) => {
  beforeAll(() => {
    process.env.TZ = tz;
  });

  it('reads components in KST across the year boundary', () => {
    expect(getKSTComponents(new Date('2026-12-31T15:00:05Z'))).toEqual({
      year: 2027, month: 1, day: 1, weekday: 5, hours: 0, minutes: 0, seconds: 5,
    });
    expect(getKSTDateString(new Date('2026-12-31T14:59:59Z'))).toBe('2026-12-31');
  });

  it('parses strings without an offset as KST and respects explicit offsets', () => {
    expect(parseKST('2026-12-30 17:55').toISOString()).toBe('2026-12-30T08:55:00.000Z');
    expect(parseKST('2025-03-01 00:00:00.0').toISOString()).toBe('2025-02-28T15:00:00.000Z');
    expect(parseKST('2026-12-30').toISOString()).toBe('2026-12-29T15:00:00.000Z');
    expect(parseKST('2026-12-30T10:00:00+00:00').toISOString()).toBe('2026-12-30T10:00:00.000Z');
    expect(parseKST('2026-12-30T10:00:00.123Z').toISOString()).toBe('2026-12-30T10:00:00.123Z');
    expect(Number.isNaN(parseKST('nope').getTime())).toBe(true);
  });

  it('round-trips a datetime-local value', () => {
    expect(toDateTimeLocalValue(new Date('2026-12-30T10:00:00Z'))).toBe('2026-12-30T19:00');
    expect(parseKST('2026-12-30T19:00').toISOString()).toBe('2026-12-30T10:00:00.000Z');
  });

  it('formats in KST', () => {
    const opts = { year: 'numeric', month: 'long', day: 'numeric' } as const;
    expect(formatKST('2026-12-31T15:30:00Z', opts)).toBe('2027년 1월 1일');
    expect(formatKST('2026-12-30', opts)).toBe('2026년 12월 30일');
    expect(formatPlayedAt('2026-12-31T15:30:00+00:00')).toBe('2027. 1. 1. (금)');
    expect(formatPlayedTime('2026-12-31T15:30:00+00:00')).toBe('00:30');
  });

  it('lists recent months in KST', () => {
    vi.useFakeTimers({ now: new Date('2026-12-31T15:00:00Z') });
    expect(getRecentKSTMonths(3)).toEqual(['2026-11', '2026-12', '2027-01']);
  });

  it('turns date-only filters into whole KST days', () => {
    expect(toKSTRangeBound('2026-12-01', 'start')).toBe('2026-11-30T15:00:00.000Z');
    expect(toKSTRangeBound('2026-12-31', 'end')).toBe('2026-12-31T14:59:59.999Z');
    expect(toKSTRangeBound('2026-12-31T00:00:00Z', 'end')).toBe('2026-12-31T00:00:00Z');
  });

  it('switches the season at KST midnight, in the provider and the inline script', () => {
    const now = new Date('2026-06-15T15:00:00Z'); // 6/16 00:00 KST
    vi.useFakeTimers({ now });
    expect(detectSeasonByDate(now)).toBe('tennis-summer');
    localStorage.clear();
    new Function(APPEARANCE_INIT_SCRIPT)();
    expect(document.documentElement.getAttribute('data-season')).toBe('tennis-summer');
  });
});
