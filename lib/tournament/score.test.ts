import { describe, expect, it } from 'vitest';
import { checkScore, trimSets } from './score';

const s = (...sets: [number, number][]) => sets.map(([p1, p2]) => ({ p1, p2 }));

describe('checkScore', () => {
  it.each([
    [s([6, 3]), 1, 'games_6'], [s([3, 6]), 2, 'games_6'], [s([6, 4], [6, 2]), 1, 'best_of_3'],
    [s([6, 4], [3, 6], [10, 8]), 1, 'best_of_3'],
  ] as const)('accepts %j', (sets, winner, format) => {
    expect(checkScore([...sets], winner, format)).toBeNull();
  });
  it.each([
    [s([3, 6]), 1, 'games_6'], [s([0, 0]), 1, 'games_6'], [s([6, 6]), 1, 'games_6'], [s([6, 3], [6, 3]), 1, 'games_6'],
    [s([6, 4]), 1, 'best_of_3'], [s([6, 4], [3, 6]), 1, 'best_of_3'], [s([6, 4], [6, 4], [6, 4]), 1, 'best_of_3'],
    [s([-1, -3]), 1, 'games_6'], [s([6.5, 3]), 1, 'games_6'], [s([100, 3]), 1, 'games_6'], [[], 1, 'games_6'],
    ['6-3', 1, 'games_6'], [[null], 1, 'games_6'],
  ] as const)('rejects %j', (sets, winner, format) => {
    expect(checkScore(sets as unknown, winner, format)).toEqual(expect.any(String));
  });
});

it('drops an unplayed third set', () => {
  expect(trimSets(s([6, 4], [6, 2], [0, 0]))).toEqual(s([6, 4], [6, 2]));
});
