import type { Metadata } from 'next';
import { OG_DEFAULTS } from '@/lib/seo';

export const metadata: Metadata = {
  title: '테니스 대회',
  description: '동호회 테니스 토너먼트의 대진표를 추첨하고, 경기 결과를 기록해 링크로 공유하세요.',
  alternates: {
    canonical: '/tournaments',
  },
  openGraph: {
    ...OG_DEFAULTS,
    title: '테니스 대회 | 서울 테니스',
    description: '대진 추첨부터 결과 공유까지, 동호회 테니스 토너먼트를 손쉽게 운영하세요.',
    url: 'https://seoul-tennis.com/tournaments',
  },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
