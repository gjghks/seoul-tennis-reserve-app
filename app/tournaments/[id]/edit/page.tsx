import type { Metadata } from 'next';
import EditTournament from '@/components/tournament/EditTournament';

export const metadata: Metadata = {
  title: '대회 정보 수정',
  robots: { index: false, follow: false },
  alternates: { canonical: null },
};

export default async function EditTournamentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <EditTournament id={id} />;
}
