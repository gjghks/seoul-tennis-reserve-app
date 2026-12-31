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

it.each(['default', 'neo-brutalism'])('sets the page attribute itself when the inline script did not run (%s)', async (stored) => {
  // notFound() 페이지는 문서를 브라우저에서 새로 만들어 <head>의 인라인 스크립트가 실행되지 않는다.
  localStorage.setItem('tennis-theme', stored);
  document.documentElement.removeAttribute('data-theme');
  await load();
  expect(document.documentElement.getAttribute('data-theme')).toBe(stored);
});

it('never puts the default theme on the page while a stored theme is being restored', async () => {
  localStorage.setItem('tennis-theme', 'default');
  document.documentElement.setAttribute('data-theme', 'default');
  const setAttribute = vi.spyOn(document.documentElement, 'setAttribute');
  await load();
  expect(setAttribute).not.toHaveBeenCalledWith('data-theme', 'neo-brutalism');
});

it('follows a theme change made in another tab', async () => {
  await load();
  localStorage.setItem('tennis-theme', 'default');
  act(() => { window.dispatchEvent(new StorageEvent('storage', { key: 'tennis-theme', newValue: 'default' })); });
  expect(box()).toBe('minimal');
  expect(document.documentElement.getAttribute('data-theme')).toBe('default');
  fireEvent.click(screen.getByRole('button'));
  expect(box()).toBe('neo');
});
