import { expect, it } from 'vitest';
import { validateTextLength } from './sanitize';

it('최소 글자 수는 DB처럼 이모지를 한 글자로 센다', () => {
  expect(validateTextLength('좋아요👍', 5, 500)).toBe(false);
  expect(validateTextLength('좋아요요👍', 5, 500)).toBe(true);
  expect(validateTextLength('코트 좋아요 👍👍', 10, 500)).toBe(false);
});
