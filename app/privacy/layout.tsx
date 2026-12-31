import type { Metadata } from 'next';
import { OG_DEFAULTS } from '@/lib/seo';

export const metadata: Metadata = {
  title: '개인정보 처리방침',
  description: '서울 테니스 개인정보 처리방침 — 처리하는 개인정보 항목, 공개 범위, 국외 이전, 보유 기간을 안내합니다.',
  alternates: {
    canonical: '/privacy',
  },
  openGraph: {
    ...OG_DEFAULTS,
    title: '개인정보 처리방침 | 서울 테니스',
    description: '서울 테니스 개인정보 처리방침 — 처리하는 개인정보 항목, 공개 범위, 국외 이전, 보유 기간을 안내합니다.',
    url: 'https://seoul-tennis.com/privacy',
  },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
