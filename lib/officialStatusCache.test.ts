// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { SeoulService } from './seoulApi';

const page = vi.fn();
const badge = (status: string) => new Response(`<span class="common-badge common-badge--a common-badge--md">${status}</span>`);
let get: typeof import('./officialStatusCache').getOfficialStatus;
let confirm: typeof import('./receptionStatus').confirmOpenedCourts;

beforeEach(async () => {
  vi.resetModules();
  delete (globalThis as { __officialStatuses?: unknown }).__officialStatuses;
  vi.useFakeTimers({ now: new Date('2026-12-31T12:00:00+09:00'), toFake: ['Date'] });
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'log').mockImplementation(() => {});
  page.mockReset().mockImplementation(async () => badge('예약마감'));
  vi.stubGlobal('fetch', page);
  ({ getOfficialStatus: get } = await import('./officialStatusCache'));
  ({ confirmOpenedCourts: confirm } = await import('./receptionStatus'));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
const later = (ms: number) => vi.setSystemTime(Date.now() + ms);

it('같은 코트는 동시에 열어도, 5분 안에 다시 열어도 한 번만 읽는다', async () => {
  const [a, b] = await Promise.all([get('S1'), get('S1')]);
  later(4 * 60_000);
  expect(await get('S1')).toEqual(a);
  expect(b).toEqual({ status: '예약마감', checkedAt: '2026-12-31T03:00:00.000Z' });
  expect(page).toHaveBeenCalledTimes(1);
  later(2 * 60_000);
  await get('S1');
  expect(page).toHaveBeenCalledTimes(2);
});

it('알림 확인이 더 나중에 읽은 상태가 있으면 그 상태를 쓴다', async () => {
  expect((await get('S1'))?.status).toBe('예약마감');
  later(2 * 60_000);
  page.mockImplementation(async () => badge('접수중'));
  const court = { SVCID: 'S1', SVCSTATNM: '예약마감', RCPTBGNDT: '2026-12-01 09:00:00.0', RCPTENDDT: '2027-01-31 18:00:00.0' } as SeoulService;
  await confirm([court], new Map([['S1', '예약마감']]), new Set(['S1']));
  expect(await get('S1')).toEqual({ status: '접수중', checkedAt: '2026-12-31T03:02:00.000Z' });
  expect(page).toHaveBeenCalledTimes(2);
});

it('알림 확인이 이전 상태로 채운 값은 확인한 상태로 보여주지 않는다', async () => {
  page.mockRejectedValue(new Error('timeout'));
  const court = { SVCID: 'S1', SVCSTATNM: '접수중', RCPTBGNDT: '2026-12-01 09:00:00.0', RCPTENDDT: '2027-01-31 18:00:00.0' } as SeoulService;
  await confirm([court], new Map([['S1', '예약마감']]), new Set(['S1']));
  expect(await get('S1')).toBeNull();
});

it('읽지 못하면 null을 주고 1분 동안 다시 읽지 않는다', async () => {
  page.mockRejectedValue(new Error('timeout'));
  expect(await get('S1')).toBeNull();
  expect(await get('S1')).toBeNull();
  expect(page).toHaveBeenCalledTimes(1);
  later(61_000);
  page.mockImplementation(async () => badge('접수중'));
  expect((await get('S1'))?.status).toBe('접수중');
});

it('모든 방문자를 합쳐 1분에 30번까지만 읽는다', async () => {
  for (let i = 0; i < 40; i++) await get(`S${i}`);
  expect(page).toHaveBeenCalledTimes(30);
  later(61_000);
  expect(await get('S39')).not.toBeNull();
});
