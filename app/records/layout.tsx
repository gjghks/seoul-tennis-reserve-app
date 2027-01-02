import type { Metadata } from 'next';
import { OG_DEFAULTS } from '@/lib/seo';

export const metadata: Metadata = {
  title: '경기 기록',
  description: '나의 테니스 경기를 기록하고 승률, 상대별 전적, 월별 활동, 자주 간 코트 등 통계를 확인하세요.',
  alternates: {
    canonical: '/records',
  },
  openGraph: {
    ...OG_DEFAULTS,
    title: '경기 기록 | 서울 테니스',
    description: '나의 테니스 경기를 기록하고 승률, 상대별 전적, 월별 활동, 자주 간 코트 등 통계를 확인하세요.',
    url: 'https://seoul-tennis.com/records',
  },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
