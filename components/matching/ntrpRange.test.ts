import { expect, it } from 'vitest';
import { ntrpRange } from './ntrpRange';

it.each([
  [3, 4.5, ' (NTRP 3-4.5)'],
  [3.5, null, ' (NTRP 3.5 이상)'],
  [null, 4, ' (NTRP 4 이하)'],
  [null, null, ''],
])('NTRP 최소 %s, 최대 %s', (ntrp_min, ntrp_max, expected) => expect(ntrpRange({ ntrp_min, ntrp_max })).toBe(expected));
