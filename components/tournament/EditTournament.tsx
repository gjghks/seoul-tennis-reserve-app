'use client';

import { useState } from 'react';
import Link from 'next/link';
import useSWR from 'swr';
import { useAuth } from '@/contexts/AuthContext';
import Spinner from '@/components/ui/Spinner';
import { cn } from '@/lib/cn';
import type { OwnedTournament } from '@/lib/constants/tournament';
import { tournamentRequest } from '@/lib/tournament/request';
import TournamentForm from './TournamentForm';
import { useTournamentStyles } from './useTournamentStyles';

export default function EditTournament({ id }: { id: string }) {
  const { user, loading } = useAuth();
  const s = useTournamentStyles();
  const [attempt, setAttempt] = useState(0);
  const { data, error, mutate } = useSWR<OwnedTournament>(user ? `/${id}` : null, (path: string) => tournamentRequest<OwnedTournament>(path), {
    revalidateOnFocus: false,
  });
  return (
    <div className={cn('min-h-screen py-8', s.t('bg-nb-bg', 'bg-gray-50 dark:bg-slate-900'))}>
      <div className="container mx-auto max-w-2xl px-4">
        <Link href={`/tournaments/${id}`} className={cn('inline-block py-2', s.text)}>← 대회로</Link>
        <h1 className={cn('mb-6 text-2xl', s.title)}>대회 정보 수정</h1>
        {!loading && !user ? <p className={s.text}>로그인이 필요합니다.</p>
          : error && !data ? <p className={s.text}>{error.message}</p>
          : !data ? <Spinner size="md" />
          : <TournamentForm key={attempt} onStale={() => mutate().then(() => setAttempt((n) => n + 1))} initialData={data.tournament} drawn={data.matches.length > 0} hasEntries={data.participants.length > 0} />}
      </div>
    </div>
  );
}
