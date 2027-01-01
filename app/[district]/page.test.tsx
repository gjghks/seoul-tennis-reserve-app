import { beforeEach, expect, it, vi } from 'vitest';

const fetchCourtsForSavedPage = vi.hoisted(() => vi.fn());
vi.mock('@/lib/seoulApi', () => ({ fetchCourtsForSavedPage, fetchTennisDataWithStatuses: fetchCourtsForSavedPage }));
vi.mock('@/components/district/DistrictContent', () => ({ default: () => null }));

import DistrictContent from '@/components/district/DistrictContent';
import DistrictPage from './page';

const open = () => DistrictPage({ params: Promise.resolve({ district: 'jung-gu' }) });

beforeEach(() => vi.clearAllMocks());

it('받은 시각과 그 구의 코트만 화면에 넘긴다', async () => {
  fetchCourtsForSavedPage.mockResolvedValue({
    courts: [{ SVCID: 'A', AREANM: '중구', SVCSTATNM: '접수중' }, { SVCID: 'B', AREANM: '강남구', SVCSTATNM: '접수중' }],
    updatedAt: '2027-01-01T01:00:00.000Z',
  });
  const page = await open();
  const content = page.props.children.find((c: { type: unknown }) => c.type === DistrictContent);
  expect(content.props).toMatchObject({ initialCourts: [{ SVCID: 'A' }], updatedAt: '2027-01-01T01:00:00.000Z' });
  expect(content.props.initialCourts).toHaveLength(1);
});

it('자료가 불완전하면 빈 목록을 저장하지 않고 이전 페이지를 남긴다', async () => {
  fetchCourtsForSavedPage.mockRejectedValue(new Error('incomplete'));
  await expect(open()).rejects.toThrow('incomplete');
});
