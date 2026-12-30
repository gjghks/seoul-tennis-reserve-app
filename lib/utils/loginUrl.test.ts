import { expect, it } from 'vitest';
import { loginUrl } from './loginUrl';

it('returns to the page, but never carries a shared bracket link', () => {
  expect(loginUrl('/')).toBe('/login');
  expect(loginUrl('/tournaments/new')).toBe('/login?redirect=%2Ftournaments%2Fnew');
  expect(loginUrl('/tournaments/share/secret')).toBe('/login');
});
