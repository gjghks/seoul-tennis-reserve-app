import { fetchCourtsForSavedPage } from '@/lib/seoulApi';
import { SLUG_TO_KOREAN, getDistrictBySlug } from '@/lib/constants/districts';
import DistrictContent from '@/components/district/DistrictContent';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { sortByAvailability } from '@/lib/utils/courtStatus';
import { toCourtList } from '@/lib/utils/courtListView';
import { jsonLdHtml, OG_DEFAULTS } from '@/lib/seo';

export const revalidate = 7200;

// 25개 구 slug만 유효. 그 외 slug는 라우팅 단계에서 실제 404 상태로 응답한다.
// (loading.tsx Suspense 스트리밍 때문에 page 안의 notFound()만으로는 200 + noindex가 나감)
export const dynamicParams = false;

interface DistrictPageProps {
  params: Promise<{
    district: string;
  }>;
}

export async function generateMetadata({ params }: DistrictPageProps): Promise<Metadata> {
  const { district } = await params;
  const districtInfo = getDistrictBySlug(district);
  
  if (!districtInfo) {
    return { title: '페이지를 찾을 수 없습니다', robots: { index: false } };
  }

  const { nameKo } = districtInfo;

  return {
    title: `${nameKo} 테니스장`,
    description: `${nameKo} 공공 테니스장 예약 현황을 확인하세요. ${nameKo} 지역 테니스 코트 위치, 운영시간, 이용료, 예약 가능 여부를 한눈에 확인하고 바로 예약하세요.`,
    keywords: [nameKo, '테니스장', '예약', '공공시설', '테니스', nameKo + ' 테니스', nameKo + ' 스포츠'],
    alternates: {
      canonical: `/${district}`,
    },
    openGraph: {
      ...OG_DEFAULTS,
      title: `${nameKo} 공공 테니스장 예약 | 서울 테니스`,
      description: `${nameKo} 공공 테니스장 예약 현황을 확인하세요.`,
      url: `https://seoul-tennis.com/${district}`,
    },
  };
}

export async function generateStaticParams() {
  return Object.keys(SLUG_TO_KOREAN).map((district) => ({
    district,
  }));
}

export default async function DistrictPage({ params }: DistrictPageProps) {
  const { district } = await params;
  const districtInfo = getDistrictBySlug(district);

  if (!districtInfo) {
    notFound();
  }

  const { courts, updatedAt } = await fetchCourtsForSavedPage();
  const districtCourts = sortByAvailability(toCourtList(courts.filter((court) => court.AREANM === districtInfo.nameKo)));

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    "name": `${districtInfo.nameKo} 공공 테니스장`,
    "description": `${districtInfo.nameKo} 지역 공공 테니스장 예약 현황 및 정보`,
    "url": `https://seoul-tennis.com/${district}`,
    "isPartOf": {
      "@type": "WebSite",
      "name": "서울 테니스",
      "url": "https://seoul-tennis.com"
    },
    "about": {
      "@type": "SportsActivityLocation",
      "name": `${districtInfo.nameKo} 테니스장`,
      "sport": "테니스"
    },
    "breadcrumb": {
      "@type": "BreadcrumbList",
      "itemListElement": [
        {
          "@type": "ListItem",
          "position": 1,
          "name": "홈",
          "item": "https://seoul-tennis.com"
        },
        {
          "@type": "ListItem",
          "position": 2,
          "name": districtInfo.nameKo,
          "item": `https://seoul-tennis.com/${district}`
        }
      ]
    }
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={jsonLdHtml(jsonLd)}
      />
      <DistrictContent 
        district={district}
        initialCourts={districtCourts}
        updatedAt={updatedAt}
        districtName={districtInfo.nameKo}
      />
    </>
  );
}
