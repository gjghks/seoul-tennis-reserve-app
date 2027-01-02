import { expect, it } from 'vitest';
import { isRealDate } from './realDate';

it.each([
  ['2027-01-10', true], ['2028-02-29', true],
  ['202701-10-02', false], ['2027-02-30', false], ['2027-13-01', false], ['20270110', false], ['2027-01-10T10:00', false], ['', false], [null, false], [20270110, false],
])('%s → %s', (value, real) => {
  expect(isRealDate(value)).toBe(real);
});
