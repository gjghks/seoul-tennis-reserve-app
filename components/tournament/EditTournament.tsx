'use client';

import { useState } from 'react';
import Link from 'next/link';
import useSWR from 'swr';
import { useAuth } from '@/contexts/AuthContext';
import LoginLostNotice from '@/components/auth/LoginLostNotice';
import Spinner from '@/components/ui/Spinner';
import { cn } from '@/lib/cn';
import type { OwnedTournament } from '@/lib/constants/tournament';
import { useStayOpen } from '@/lib/hooks/useStayOpen';
import { tournamentRequest } from '@/lib/tournament/request';
import { loginUrl } from '@/lib/utils/loginUrl';
import TournamentForm from './TournamentForm';
import TournamentLoadError from './TournamentLoadError';
import { useTournamentStyles } from './useTournamentStyles';

export default function EditTournament({ id }: { id: string }) {
  const { user, loading } = useAuth();
  const opened = useStayOpen(!!user);
  const s = useTournamentStyles();
  const [attempt, setAttempt] = useState(0);
  const { data, error, isValidating, mutate } = useSWR<OwnedTournament>(opened ? `/${id}` : null, (path: string) => tournamentRequest<OwnedTournament>(path), {
    revalidateOnFocus: false,
  });
  // 로그인이 풀리면 받아 둔 대회도 지워지므로, 마지막으로 받은 대회를 따로 들고 있어 쓰던 내용이 사라지지 않게 한다.
  const [kept, setKept] = useState<OwnedTournament | null>(null);
  if (data && data !== kept) setKept(data);
  const shown = data ?? (kept?.tournament.id === id ? kept : undefined);

  return (
    <div className={cn('min-h-screen py-8', s.t('bg-nb-bg', 'bg-gray-50 dark:bg-slate-900'))}>
      <div className="container mx-auto max-w-2xl px-4">
        <Link href={`/tournaments/${id}`} className={cn('inline-block py-2', s.text)}>← 대회로</Link>
        <h1 className={cn('mb-6 text-2xl', s.title)}>대회 정보 수정</h1>
        {!loading && !opened ? (
          <>
            <p className={cn('mb-4', s.text)}>로그인이 필요합니다.</p>
            <Link href={loginUrl(`/tournaments/${id}/edit`)} className={cn('inline-block', s.primary)}>로그인하기</Link>
          </>
        ) : error && !shown ? <TournamentLoadError error={error} path={`/tournaments/${id}/edit`} isRetrying={isValidating} onRetry={() => { void mutate(); }} />
          : !shown ? <Spinner size="md" />
          : (
            <>
              <LoginLostNotice />
              <TournamentForm key={attempt} onStale={() => mutate().then(() => setAttempt((n) => n + 1))} initialData={shown.tournament} drawn={shown.matches.length > 0} hasEntries={shown.participants.length > 0} />
            </>
          )}
      </div>
    </div>
  );
}
