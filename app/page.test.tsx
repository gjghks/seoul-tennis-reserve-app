import { expect, it, vi } from 'vitest';

const fetchCourtsForSavedPage = vi.hoisted(() => vi.fn());
vi.mock('@/lib/seoulApi', () => ({ fetchCourtsForSavedPage, fetchTennisDataWithStatuses: fetchCourtsForSavedPage }));
vi.mock('@/components/home/HomeContent', () => ({ default: () => null }));

import Home from './page';

it('구별 코트 수를 넘긴다', async () => {
  fetchCourtsForSavedPage.mockResolvedValue({ courts: [{ SVCID: 'S1', AREANM: '강남구', PLACENM: '테니스장', SVCSTATNM: '접수중' }], updatedAt: '2027-01-02T00:00:00.000Z' });
  expect((await Home()).props.initialStats['강남구']).toBeTruthy();
});

it('불완전한 목록이면 빈 화면을 저장하지 않고 오류를 내 이전 화면을 남긴다', async () => {
  fetchCourtsForSavedPage.mockRejectedValue(new Error('incomplete'));
  await expect(Home()).rejects.toThrow('incomplete');
});
