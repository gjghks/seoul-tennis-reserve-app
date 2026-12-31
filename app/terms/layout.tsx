import type { Metadata } from 'next';
import { OG_DEFAULTS } from '@/lib/seo';

export const metadata: Metadata = {
  title: '이용약관',
  description: '서울 테니스 서비스 이용약관입니다.',
  alternates: {
    canonical: '/terms',
  },
  openGraph: {
    ...OG_DEFAULTS,
    title: '이용약관 | 서울 테니스',
    description: '서울 테니스 서비스 이용약관입니다.',
    url: 'https://seoul-tennis.com/terms',
  },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
