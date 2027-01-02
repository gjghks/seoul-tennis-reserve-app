import { render } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const reloadPage = vi.hoisted(() => vi.fn());
vi.mock('@/lib/signOutCleanup', () => ({ reloadPage }));
import { retryImport, retryPage } from './retryImport';

const Part = () => null;
const failed = () => Object.assign(new Error('Loading chunk 1 failed.'), { name: 'ChunkLoadError' });

beforeEach(() => { vi.useFakeTimers(); reloadPage.mockClear(); });
afterEach(() => vi.useRealTimers());

it('한 번 받지 못한 파일은 다시 받는다', async () => {
  const load = vi.fn().mockRejectedValueOnce(failed()).mockResolvedValue({ default: Part });
  const result = retryImport(load);
  await vi.runAllTimersAsync();
  expect((await result).default).toBe(Part);
  expect(load).toHaveBeenCalledTimes(2);
});

it('끝내 받지 못하면 꼭 필요한 부분은 오류를 내고, 없어도 되는 부분은 비워 둔다', async () => {
  const load = vi.fn(async (): Promise<{ default: typeof Part }> => { throw failed(); });
  const required = expect(retryImport(load)).rejects.toThrow('Loading chunk');
  const optional = retryImport(load, { optional: true });
  await vi.runAllTimersAsync();
  await required;
  expect(load).toHaveBeenCalledTimes(6);
  const Empty = (await optional).default;
  const { container } = render(<Empty />);
  expect(container.innerHTML).toBe('');
});

it('파일을 받지 못한 오류는 페이지를 새로 불러오고, 다른 오류는 다시 그린다', () => {
  const reset = vi.fn();
  retryPage(new Error('x'), reset);
  expect([reset.mock.calls.length, reloadPage.mock.calls.length]).toEqual([1, 0]);
  retryPage(failed(), reset);
  expect([reset.mock.calls.length, reloadPage.mock.calls.length]).toEqual([1, 1]);
});
