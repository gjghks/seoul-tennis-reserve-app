import type { Metadata } from 'next';
import { fetchCourtsForSavedPage } from '@/lib/seoulApi';
import HomeContent from '@/components/home/HomeContent';
import { buildByDistrict } from '@/lib/utils/tennisDistrictStats';

export const revalidate = 7200;

export const metadata: Metadata = {
  alternates: {
    canonical: '/',
  },
};

export default async function Home() {
  // 불완전한 목록이면 오류가 나고, 이전에 저장한 화면이 그대로 남는다.
  const { courts } = await fetchCourtsForSavedPage();
  const initialStats = buildByDistrict(courts);

  return <HomeContent initialStats={initialStats} />;
}
