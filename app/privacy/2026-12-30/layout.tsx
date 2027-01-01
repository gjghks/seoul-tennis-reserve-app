import type { Metadata } from 'next';
import { OG_DEFAULTS } from '@/lib/seo';

export const metadata: Metadata = {
  // 상위 layout이 제목을 정해 루트의 제목 틀이 적용되지 않는다.
  title: { absolute: '이전 개인정보 처리방침 (2026-12-30) | 서울 테니스' },
  description: '2026년 12월 30일부터 12월 31일까지 적용된 서울 테니스의 이전 개인정보 처리방침입니다.',
  openGraph: {
    ...OG_DEFAULTS,
    title: '이전 개인정보 처리방침 (2026-12-30) | 서울 테니스',
    description: '2026년 12월 30일부터 12월 31일까지 적용된 이전 방침입니다.',
    url: 'https://seoul-tennis.com/privacy/2026-12-30',
  },
  alternates: { canonical: '/privacy/2026-12-30' },
  robots: { index: false },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
