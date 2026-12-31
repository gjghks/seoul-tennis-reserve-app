import { render } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ModeProvider } from './ModeContext';

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
  document.documentElement.className = '';
});

it.each([
  ['system', true, true],
  ['dark', false, true],
  ['light', true, false],
])('applies mode %s (OS dark: %s) when the inline script did not run', (mode, osDark, dark) => {
  vi.stubGlobal('matchMedia', () => ({ matches: osDark, addEventListener() {}, removeEventListener() {} }));
  localStorage.setItem('tennis-mode', mode);
  document.documentElement.removeAttribute('data-mode');
  render(<ModeProvider>{null}</ModeProvider>);
  expect(document.documentElement.classList.contains('dark')).toBe(dark);
  expect(document.documentElement.getAttribute('data-mode')).toBe(mode);
});
