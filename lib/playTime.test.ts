import { expect, it } from 'vitest';
import { endTimeAfterStartChange, isPlayTimeRange } from './playTime';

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
