import { Metadata } from 'next';
import MatchingPostDetail from '@/components/matching/MatchingPostDetail';
import { OG_DEFAULTS } from '@/lib/seo';

type Props = { params: Promise<{ id: string }> };

// 주소를 직접 정하지 않으면 layout의 목록 주소(/matching)를 물려받아, 공유한 글이 목록으로 소개된다.
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const path = `/matching/${(await params).id}`;
  const title = '테니스 매칭 상세 | 서울 테니스';
  const description = '테니스 파트너 매칭 상세 정보입니다.';
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: path },
    openGraph: {
      ...OG_DEFAULTS,
      title,
      description,
      url: `https://seoul-tennis.com${path}`,
    },
  };
}

export default async function MatchingDetailPage({ params }: Props) {
  const { id } = await params;
  return <MatchingPostDetail id={id} />;
}
