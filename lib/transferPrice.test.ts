import { expect, it } from 'vitest';
import { transferPriceError } from './transferPrice';

const OVER = '양도가는 원가보다 비쌀 수 없습니다.';
const NO_ORIGINAL = '원가를 입력해주세요.';
const INVALID = '가격을 0원 이상의 숫자로 입력해주세요.';

it.each([
  [10000, 10000, false, null],
  [10000, 5000, false, null],
  [10000, 10001, false, OVER],
  [0, 5000, false, NO_ORIGINAL],
  [undefined, 5000, false, NO_ORIGINAL],
  [null, null, undefined, null],
  [0, 0, false, null],
  // 무료 나눔은 양도가를 쓰지 않는다.
  [0, 0, true, null],
  [10000, 99999, true, null],
  // DB가 숫자로 바꿔 저장할 수 있는 글자도 검사를 피하지 못한다.
  ['10000', '99999', false, INVALID],
  [10000, -1, false, INVALID],
  [10000, 1.5, false, INVALID],
  [-1, 0, true, INVALID],
  [10000, 99999, 'true', OVER],
  [3_000_000_000, 1, false, INVALID],
])('원가 %j, 양도가 %j, 무료 %j → %j', (original_price, asking_price, is_free, expected) => {
  expect(transferPriceError({ original_price, asking_price, is_free })).toBe(expected);
});
