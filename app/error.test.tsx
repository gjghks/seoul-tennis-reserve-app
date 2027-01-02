import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

const reloadPage = vi.hoisted(() => vi.fn());
vi.mock('@/lib/signOutCleanup', () => ({ reloadPage }));
vi.mock('@/lib/cn', () => ({ useThemeClass: () => (neo: string) => neo }));
vi.mock('@/contexts/ThemeContext', () => ({ useTheme: () => ({ isNeoBrutalism: true }) }));
import ErrorPage from './error';
import GlobalError from './global-error';
import DistrictError from './[district]/error';
import CourtError from './[district]/[courtId]/error';
import GuideError from './guide/[district]/error';
import MyError from './my/error';
import RecordsError from './records/error';
import RecordError from './records/[id]/error';

const PAGES = { ErrorPage, GlobalError, DistrictError, CourtError, GuideError, MyError, RecordsError, RecordError };

describe.each(Object.entries(PAGES))('%s', (_, Page) => it.each([['ChunkLoadError', 0, 1], ['Error', 1, 0]])('%s: 다시 시도', (name, resets, reloads) => {
  vi.spyOn(console, 'error').mockImplementation(() => {}); // global-error는 html부터 그린다
  reloadPage.mockClear();
  const reset = vi.fn();
  render(<Page error={Object.assign(new Error('x'), { name })} reset={reset} />);
  fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
  expect(reset).toHaveBeenCalledTimes(resets);
  expect(reloadPage).toHaveBeenCalledTimes(reloads);
}));
