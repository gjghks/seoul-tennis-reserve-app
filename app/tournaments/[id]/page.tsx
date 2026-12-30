import { Metadata } from 'next';
import TournamentDetail from '@/components/tournament/TournamentDetail';

export const metadata: Metadata = {
  title: '테니스 대진표',
  robots: { index: false, follow: false },
  alternates: { canonical: null },
};

export default async function TournamentDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <TournamentDetail id={id} />;
}
