import { act, renderHook } from '@testing-library/react';
import { SWRConfig } from 'swr';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useDustAlert, useKmaWeather } from './useWeatherData';

const fetchMock = vi.fn();
const wrapper = ({ children }: { children: React.ReactNode }) => <SWRConfig value={{ provider: () => new Map() }}>{children}</SWRConfig>;
const ok = (body: object) => ({ ok: true, json: async () => body });
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const MINUTE = 60_000;

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('fetch', fetchMock.mockReset());
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('asks for the weather again a minute after an empty answer, then returns to the normal pace', async () => {
  fetchMock.mockResolvedValue(ok({ temperature: null }));
  const { result } = renderHook(() => useKmaWeather(60, 127), { wrapper });
  await pass(0);
  expect(result.current.data).toEqual({ temperature: null });

  fetchMock.mockResolvedValue(ok({ temperature: -6.3 }));
  await pass(MINUTE);
  expect(result.current.data).toEqual({ temperature: -6.3 });
  expect(fetchMock).toHaveBeenCalledTimes(2);
  await pass(5 * MINUTE);
  expect(fetchMock).toHaveBeenCalledTimes(2);
});

it('keeps the last alert through failed lookups, but not past three hours', async () => {
  const alert = { hasAlert: true, updatedAt: new Date().toISOString() };
  fetchMock.mockResolvedValue(ok(alert));
  const { result } = renderHook(() => useDustAlert(), { wrapper });
  await pass(0);
  fetchMock.mockResolvedValue({ ok: false, status: 503 });
  await pass(175 * MINUTE);
  expect(fetchMock.mock.calls.length).toBeGreaterThan(1);
  expect(result.current).toEqual(alert);
  await pass(6 * MINUTE);
  expect(result.current).toBeUndefined();

  const cleared = { hasAlert: false, updatedAt: new Date().toISOString() };
  fetchMock.mockResolvedValue(ok(cleared));
  await pass(40 * MINUTE);
  expect(result.current).toEqual(cleared);
});

it('treats a failed first lookup as unknown', async () => {
  fetchMock.mockResolvedValue({ ok: false, status: 503 });
  const { result } = renderHook(() => useDustAlert(), { wrapper });
  await pass(0);
  expect(result.current).toBeUndefined();
});
