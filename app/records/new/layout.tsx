import type { Metadata } from 'next';
import { OG_DEFAULTS } from '@/lib/seo';

export const metadata: Metadata = {
  // 상위 layout이 제목을 정해 루트의 제목 틀이 적용되지 않는다.
  title: { absolute: '새 경기 기록 | 서울 테니스' },
  description: '테니스 경기 결과를 기록하세요 — 스코어, 상대, 코트, 비용 등을 입력할 수 있습니다.',
  alternates: {
    canonical: '/records/new',
  },
  openGraph: {
    ...OG_DEFAULTS,
    title: '새 경기 기록 | 서울 테니스',
    description: '테니스 경기 결과를 기록하세요 — 스코어, 상대, 코트, 비용 등을 입력할 수 있습니다.',
    url: 'https://seoul-tennis.com/records/new',
  },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
