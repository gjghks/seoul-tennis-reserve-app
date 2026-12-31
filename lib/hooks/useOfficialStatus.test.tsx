import { renderHook, waitFor } from '@testing-library/react';
import { SWRConfig } from 'swr';
import { afterEach, expect, it, vi } from 'vitest';
import type { SeoulService } from '@/lib/seoulApi';
import { useOfficialStatus } from './useOfficialStatus';

const court = (SVCID: string, SVCSTATNM: string) => ({ SVCID, SVCSTATNM }) as SeoulService;
const wrapper = ({ children }: { children: React.ReactNode }) => <SWRConfig value={{ provider: () => new Map() }}>{children}</SWRConfig>;
const show = (one: SeoulService) => renderHook(() => useOfficialStatus(one), { wrapper });
afterEach(() => vi.unstubAllGlobals());

it('공식 페이지의 상태와 확인한 시각을 쓴다', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ status: '접수중', checkedAt: 'T' })));
  const { result } = show(court('S1', '예약마감'));
  expect(result.current.court.SVCSTATNM).toBe('예약마감');
  await waitFor(() => expect(result.current).toMatchObject({ court: { SVCSTATNM: '접수중' }, checkedAt: 'T' }));
});

it.each([['확인 못 함', async () => Response.json({ status: null })], ['오류', async () => new Response('', { status: 429 })]])('%s: 받은 상태를 그대로 둔다', async (_, respond) => {
  const fetchMock = vi.fn(respond);
  vi.stubGlobal('fetch', fetchMock);
  const { result } = show(court('S1', '예약마감'));
  await waitFor(() => expect(fetchMock).toHaveBeenCalled());
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(result.current).toEqual({ court: court('S1', '예약마감') });
});

it('외부 시설과 접수가 끝난 코트는 묻지 않는다', () => {
  const fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
  show(court('INDEP_1', '접수중'));
  show(court('S1', '접수종료'));
  expect(fetchMock).not.toHaveBeenCalled();
});

it('다시 확인하지 못하면 오래된 답 대신 받은 상태를 쓴다', async () => {
  const cache = new Map();
  const shared = ({ children }: { children: React.ReactNode }) => <SWRConfig value={{ provider: () => cache, dedupingInterval: 0 }}>{children}</SWRConfig>;
  const open = () => renderHook(() => useOfficialStatus(court('S1', '예약마감')), { wrapper: shared });
  const start = Date.now();
  const now = vi.spyOn(Date, 'now').mockReturnValue(start);
  const fetchMock = vi.fn(async () => Response.json({ status: '접수중', checkedAt: 'T' }));
  vi.stubGlobal('fetch', fetchMock);
  const first = open();
  await waitFor(() => expect(first.result.current.checkedAt).toBe('T'));
  first.unmount();

  now.mockReturnValue(start + 24 * 60 * 60_000);
  fetchMock.mockImplementation(async () => new Response('', { status: 429 }));
  const { result } = open();
  await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(result.current).toEqual({ court: court('S1', '예약마감') });
  now.mockRestore();
});
