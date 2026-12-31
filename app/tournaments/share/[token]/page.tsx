import { cache } from 'react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import SharedTournamentView from '@/components/tournament/SharedTournamentView';
import { getSharedTournament } from '@/lib/tournament/server';
import { OG_DEFAULTS } from '@/lib/seo';

export const dynamic = 'force-dynamic';

const load = cache(getSharedTournament);
type Props = { params: Promise<{ token: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const title = (await load((await params).token))?.tournament.title ?? '테니스 대진표';
  const description = '대진표와 경기 결과를 확인해보세요.';
  return {
    title,
    description,
    // 참가자 이름이 있는 비공개 주소라 검색에 나오지 않게 하고, 다른 사이트로 주소를 넘기지 않는다.
    robots: { index: false, follow: false },
    referrer: 'no-referrer',
    alternates: { canonical: null },
    openGraph: {
      ...OG_DEFAULTS,
      title,
      description,
    },
  };
}

export default async function SharedTournamentPage({ params }: Props) {
  const { token } = await params;
  const shared = await load(token);
  if (!shared) notFound();
  return <SharedTournamentView token={token} initial={shared} />;
}
