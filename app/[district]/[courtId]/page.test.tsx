import { expect, it, vi } from 'vitest';

const row = vi.hoisted(() => ({ SVCID: 'S1', SVCNM: '계남 (평일 08시~18시)', AREANM: '중구', PLACENM: '계남', SVCSTATNM: '접수중', V_MIN: '08:00', V_MAX: '18:00' }));
vi.mock('@/lib/seoulApi', () => ({
  fetchTennisDataWithStatuses: async () => [row],
  getServedDataMeta: () => ({ lastUpdatedAt: '2027-01-01T01:00:00.000Z', isStale: false }),
}));
vi.mock('@/lib/openDates', () => ({ getOpenDates: async () => null }));
vi.mock('@/components/court-detail/CourtDetailClient', () => ({ default: () => null }));
vi.mock('@/components/court-detail/CourtDetailFallback', () => ({ default: () => null }));

import { renderToString } from 'react-dom/server';
import CourtDetailClient from '@/components/court-detail/CourtDetailClient';
import CourtDetailPage from './page';

const open = () => CourtDetailPage({ params: Promise.resolve({ district: 'jung-gu', courtId: 'S1' }) });

it('자료를 받은 시각을 화면에 넘긴다', async () => {
  const content = (await open()).props.children.find((c: { type: unknown }) => c.type === CourtDetailClient);
  expect(content.props).toMatchObject({ court: { SVCID: 'S1' }, savedAt: '2027-01-01T01:00:00.000Z' });
});

it('한 회차의 시간을 시설이 매일 여는 시간이라고 검색 엔진에 알리지 않는다', async () => {
  const html = renderToString(await open());
  expect(html).toContain('SportsActivityLocation');
  expect(html).not.toContain('openingHours');
});
