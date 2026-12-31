// @vitest-environment node
import { NextRequest } from 'next/server';
import { beforeEach, expect, it, vi } from 'vitest';

const official = vi.hoisted(() => vi.fn());
vi.mock('@/lib/officialStatusCache', () => ({ getOfficialStatus: official }));
vi.mock('@/lib/seoulApi', () => ({
  fetchTennisAvailability: async () => [['S1', '예약마감'], ['S2', '접수종료'], ['XML-1', '접수중'], ['INDEP_1', '접수중']].map(([SVCID, SVCSTATNM]) => ({ SVCID, SVCSTATNM })),
}));
import { GET } from './route';

const get = async (id: string) => (await GET(new NextRequest(`http://x/api/court-status?svcId=${encodeURIComponent(id)}`))).json();
beforeEach(() => { official.mockReset().mockResolvedValue({ status: '접수중', checkedAt: 'T' }); });

it('접수 기간인 서울시 코트의 공식 상태를 준다', async () => {
  expect(await get('S1')).toEqual({ status: '접수중', checkedAt: 'T' });
  official.mockResolvedValue(null);
  expect(await get('S1')).toEqual({ status: null });
});

it.each(['S2', 'XML-1', 'INDEP_1', 'S999', '../x'])('확인할 필요가 없거나 목록에 없는 코트는 읽지 않는다: %s', async (id) => {
  expect(await get(id)).toEqual({ status: null });
  expect(official).not.toHaveBeenCalled();
});
