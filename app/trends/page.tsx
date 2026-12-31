import type { Metadata } from 'next';
import TrendsContent from '@/components/trends/TrendsContent';
import { jsonLdHtml, OG_DEFAULTS } from '@/lib/seo';

export const revalidate = 86400;

export const metadata: Metadata = {
  title: '예약 현황 추이',
  description:
    '서울시 테니스장 예약 회차 가운데 접수 중인 비율이 요일별·날짜별로 어떻게 달라지는지 확인하세요.',
  keywords: ['서울 테니스 예약', '테니스장 트렌드'],
  alternates: { canonical: '/trends' },
  openGraph: {
    ...OG_DEFAULTS,
    title: '예약 현황 추이 | 서울 테니스',
    description: '서울시 테니스장의 접수 현황이 요일별·날짜별로 어떻게 달라지는지 확인하세요.',
    url: 'https://seoul-tennis.com/trends',
  },
};

export default function TrendsPage() {
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    name: '예약 현황 추이',
    description: '서울시 테니스장 접수 현황의 요일별·날짜별 추이',
    url: 'https://seoul-tennis.com/trends',
    breadcrumb: {
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: '홈', item: 'https://seoul-tennis.com' },
        { '@type': 'ListItem', position: 2, name: '예약 현황 추이', item: 'https://seoul-tennis.com/trends' },
      ],
    },
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={jsonLdHtml(jsonLd)}
      />
      <TrendsContent />
    </>
  );
}
