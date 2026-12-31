import { act, fireEvent, screen } from '@testing-library/react';
import { hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ThemeProvider, useTheme } from './ThemeContext';

const Box = () => {
  const { isNeoBrutalism, toggleTheme } = useTheme();
  return <button type="button" className={isNeoBrutalism ? 'neo' : 'minimal'} onClick={toggleTheme}>box</button>;
};
const app = <ThemeProvider><Box /></ThemeProvider>;
let container: HTMLElement;
let root: ReturnType<typeof hydrateRoot>;
const onRecoverableError = vi.fn();

/** 서버 HTML을 넣고 그 위에 hydrate한다. 서버에는 저장된 테마가 없다. */
const load = async () => {
  const stored = localStorage.getItem('tennis-theme');
  localStorage.clear();
  container.innerHTML = renderToString(app);
  if (stored) localStorage.setItem('tennis-theme', stored);
  await act(async () => { root = hydrateRoot(container, app, { onRecoverableError }); });
};
const box = () => screen.getByRole('button').className;

beforeEach(() => {
  localStorage.clear();
  onRecoverableError.mockClear();
  container = document.body.appendChild(document.createElement('div'));
});
afterEach(async () => {
  vi.restoreAllMocks();
  await act(async () => root.unmount());
  container.remove();
});

it('applies a stored minimal theme to server-rendered elements after a full page load', async () => {
  const error = vi.spyOn(console, 'error').mockImplementation(() => {});
  localStorage.setItem('tennis-theme', 'default');
  await load();
  expect(box()).toBe('minimal');
  expect(localStorage.getItem('tennis-theme')).toBe('default');
  expect(error).not.toHaveBeenCalled(); // no hydration mismatch
  expect(onRecoverableError).not.toHaveBeenCalled();
});

it.each([null, 'neo-brutalism', 'broken'])('uses neo-brutalism when %s is stored', async (stored) => {
  if (stored) localStorage.setItem('tennis-theme', stored);
  await load();
  expect(box()).toBe('neo');
});

it('switches, stores the choice and updates the page attribute', async () => {
  await load();
  fireEvent.click(screen.getByRole('button'));
  expect(box()).toBe('minimal');
  expect(localStorage.getItem('tennis-theme')).toBe('default');
  expect(document.documentElement.getAttribute('data-theme')).toBe('default');
  fireEvent.click(screen.getByRole('button'));
  expect(box()).toBe('neo');
  expect(localStorage.getItem('tennis-theme')).toBe('neo-brutalism');
});

it('still switches when the browser blocks storage', async () => {
  await load();
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
  fireEvent.click(screen.getByRole('button'));
  expect(box()).toBe('minimal');
  fireEvent.click(screen.getByRole('button'));
  expect(box()).toBe('neo');
});
