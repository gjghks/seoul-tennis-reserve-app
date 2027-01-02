import { afterEach, expect, it, vi } from 'vitest';
import { endTimeAfterStartChange, hasStarted, isPlayTimeRange } from './playTime';

it.each([
  ['09:00', '11:00', true],
  ['06:00', '22:00', true],
  ['23:00', '01:00', true], // 자정을 넘기는 경기
  ['20:00', '02:00', true],
  ['20:00:00', '22:00:00', true],
  ['14:00', '11:00', false],
  ['20:00', '11:00', false],
  ['09:00', '09:00', false],
  ['09:00', '25:00', false],
  ['09:00', '11시', false],
  ['09:00', 11, false],
])('%s ~ %s → %s', (start, end, ok) => {
  expect(isPlayTimeRange(start, end)).toBe(ok);
});

it.each([
  ['14:00', '11:00', false, '16:00'], // 고르지 않은 종료는 시작을 따라간다
  ['23:00', '11:00', false, '01:00'],
  ['17:00', '19:00', true, '19:00'], // 직접 고른 종료는 맞는 동안 그대로 둔다
  ['18:00', '19:00', true, '19:00'],
  ['14:00', '12:00', true, '16:00'], // 더는 맞지 않으면 두 시간으로
  ['14:00', '', false, ''],
])('new start %s, end %s, chosen %s → end %s', (start, end, chosen, expected) => {
  expect(endTimeAfterStartChange(start, end, chosen)).toBe(expected);
});

afterEach(() => vi.useRealTimers());

it.each([
  ['2027-01-02', '09:00', true],
  ['2027-01-02', '20:00:00', true], // 시작 시각부터 시작한 경기다
  ['2027-01-02', '20:01', false],
  ['2027-01-02', '23:00', false], // 자정을 넘기는 경기도 시작만 본다
  ['2027-01-01', '23:00', true],
  ['2027-01-03', '09:00', false],
  ['2027-01-02', '오전', false], // 읽을 수 없는 시간은 시작한 것으로 보지 않는다
  ['2027-01-02', null, false],
])('20:00 KST에 %s %s 경기가 시작했는지 → %s', (date, start, started) => {
  vi.useFakeTimers({ now: new Date('2027-01-02T11:00:00Z'), toFake: ['Date'] });
  expect(hasStarted(date, start)).toBe(started);
});
