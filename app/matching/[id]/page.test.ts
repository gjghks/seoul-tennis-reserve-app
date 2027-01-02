import { expect, it, vi } from 'vitest';

vi.mock('@/components/matching/MatchingPostDetail', () => ({ default: () => null }));

it('모집글의 공유 주소는 목록이 아니라 그 글이다', async () => {
  const { generateMetadata } = await import('./page');
  const meta = await generateMetadata({ params: Promise.resolve({ id: 'post-1' }) });
  expect(meta.alternates?.canonical).toBe('/matching/post-1');
  expect(meta.openGraph).toMatchObject({
    title: '테니스 매칭 상세 | 서울 테니스',
    url: 'https://seoul-tennis.com/matching/post-1',
    images: ['/opengraph-image'],
  });
});
