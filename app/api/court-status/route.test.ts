// @vitest-environment node
import { NextRequest } from 'next/server';
import { beforeEach, expect, it, vi } from 'vitest';

const official = vi.hoisted(() => vi.fn());
vi.mock('@/lib/officialStatusCache', () => ({ getOfficialStatus: official }));
const COURTS = [['S1', '예약마감'], ['S2', '접수종료'], ['XML-1', '접수중'], ['INDEP_1', '접수중']].map(([SVCID, SVCSTATNM]) => ({ SVCID, SVCSTATNM }));
const list = vi.hoisted(() => ({ cached: null as unknown, load: vi.fn() }));
vi.mock('@/lib/seoulApi', () => ({ fetchTennisAvailability: list.load, getCachedTennisData: () => list.cached }));
import { GET } from './route';

const get = async (id: string) => (await GET(new NextRequest(`http://x/api/court-status?svcId=${encodeURIComponent(id)}`))).json();
beforeEach(() => { list.cached = null; list.load.mockReset().mockResolvedValue(COURTS); official.mockReset().mockResolvedValue({ status: '접수중', checkedAt: 'T' }); });

it('접수 기간인 서울시 코트의 공식 상태를 준다', async () => {
  expect(await get('S1')).toEqual({ status: '접수중', checkedAt: 'T' });
  official.mockResolvedValue(null);
  expect(await get('S1')).toEqual({ status: null });
});

it.each(['S2', 'XML-1', 'INDEP_1', 'S999', '../x'])('확인할 필요가 없거나 목록에 없는 코트는 읽지 않는다: %s', async (id) => {
  expect(await get(id)).toEqual({ status: null });
  expect(official).not.toHaveBeenCalled();
});

it('가진 목록에 있으면 서울시 API를 기다리지 않고, 없으면 새로 받는다', async () => {
  list.cached = { data: COURTS.slice(0, 1) };
  expect((await get('S1')).status).toBe('접수중');
  expect(list.load).not.toHaveBeenCalled();
  await get('S2');
  expect(list.load).toHaveBeenCalledTimes(1);
});
