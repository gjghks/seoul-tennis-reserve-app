import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: '이전 개인정보 처리방침 (2026-10-01)',
  description: '2026년 10월 1일부터 12월 29일까지 적용된 서울 테니스의 이전 개인정보 처리방침입니다.',
  openGraph: {
    title: '이전 개인정보 처리방침 (2026-10-01) | 서울 테니스',
    description: '2026년 10월 1일부터 12월 29일까지 적용된 이전 방침입니다.',
    url: 'https://seoul-tennis.com/privacy/2026-10-01',
    type: 'website',
  },
  alternates: { canonical: '/privacy/2026-10-01' },
  robots: { index: false },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
