import type { Metadata } from 'next';
import SchoolCourtsGuideContent from '@/components/guide/SchoolCourtsGuideContent';
import { OG_DEFAULTS } from '@/lib/seo';

export const metadata: Metadata = {
  alternates: {
    canonical: '/guide/school-courts',
  },
  title: '학교 테니스장 이용 가이드',
  description: '서울시 학교체육시설 개방 프로그램을 통해 이용할 수 있는 학교 테니스장 안내. 개방 학교 목록과 예약 방법.',
  openGraph: {
    ...OG_DEFAULTS,
    title: '학교 테니스장 이용 가이드 | 서울 테니스',
    description: '서울시 학교체육시설 개방 프로그램을 통해 이용할 수 있는 학교 테니스장 안내. 개방 학교 목록과 예약 방법.',
    url: 'https://seoul-tennis.com/guide/school-courts',
    type: 'article',
  },
};

export default function SchoolCourtsGuidePage() {
  return <SchoolCourtsGuideContent />;
}
