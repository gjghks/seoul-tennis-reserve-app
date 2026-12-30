import { expect, it } from 'vitest';
import { getDisplayName } from './profile';

it('never derives a public name from the email address', () => {
  expect(getDisplayName({ nickname: null, full_name: '', email: 'secret.id@example.com' } as never)).toBe('익명');
  expect(getDisplayName({ nickname: '닉', full_name: '이름' })).toBe('닉');
  expect(getDisplayName({ nickname: null, full_name: '이름' })).toBe('이름');
  expect(getDisplayName(null)).toBe('익명');
});
