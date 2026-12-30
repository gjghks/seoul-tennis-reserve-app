import { describe, expect, it } from 'vitest';
import { entryLimit, entryName, parseEntries } from './entries';

describe('parseEntries', () => {
  it('reads one name per line and skips blanks, spaces and list numbers', () => {
    expect(parseEntries(' 홍길동 \n\n2. 김철수\r\n3) 이영희', 'singles')).toEqual({
      entries: [{ name: '홍길동', partner_name: null }, { name: '김철수', partner_name: null }, { name: '이영희', partner_name: null }],
      error: null,
    });
  });
  it('reads doubles teams', () => {
    expect(parseEntries('홍길동 / 김철수', 'mens_doubles').entries).toEqual([{ name: '홍길동', partner_name: '김철수' }]);
  });
  it.each([
    ['홍길동', 'mens_doubles'], ['홍길동/', 'mixed_doubles'], ['가/나/다', 'womens_doubles'],
    ['홍길동/김철수', 'singles'], ['홍길동/김철수', 'random_doubles'], ['가'.repeat(51), 'singles'],
  ] as const)('explains the wrong line: %s (%s)', (text, type) => {
    const result = parseEntries(`${text}`, type);
    expect(result.entries).toEqual([]);
    expect(result.error).toMatch(/^1번째 줄/);
  });
  it('allows two people with the same name', () => {
    expect(parseEntries('김민수\n김민수', 'singles').entries).toHaveLength(2);
  });
});

it('counts people for random doubles and teams otherwise', () => {
  expect(entryLimit('random_doubles', 8)).toBe(16);
  expect(entryLimit('mens_doubles', 8)).toBe(8);
});
it('shows both names of a team', () => {
  expect(entryName({ name: '가', partner_name: '나' })).toBe('가 / 나');
  expect(entryName({ name: '가', partner_name: null })).toBe('가');
});
