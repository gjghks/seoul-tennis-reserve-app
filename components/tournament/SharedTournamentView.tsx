'use client';

import useSWR from 'swr';
import { cn } from '@/lib/cn';
import type { SharedTournament } from '@/lib/constants/tournament';
import { RequestError, tournamentRequest } from '@/lib/tournament/request';
import TournamentBoard from './TournamentBoard';
import { useTournamentStyles } from './useTournamentStyles';

export default function SharedTournamentView({ token, initial }: { token: string; initial: SharedTournament }) {
  const s = useTournamentStyles();
  const { data = initial, error } = useSWR<SharedTournament>(`/share/${token}`, (path: string) => tournamentRequest<SharedTournament>(path), {
    fallbackData: initial,
    refreshInterval: 30_000,
  });
  // 주최자가 링크를 바꾸거나 대회를 지우면 열어 둔 화면에서도 내린다.
  const closed = error instanceof RequestError && error.status === 404;

  return (
    <div className={cn('min-h-screen py-6', s.t('bg-nb-bg', 'bg-gray-50 dark:bg-slate-900'))}>
      <div className="container mx-auto max-w-4xl space-y-4 px-4">
        {closed ? (
          <p className={cn('mt-16 text-center', s.text)}>더 이상 볼 수 없는 링크입니다. 주최자에게 새 링크를 받아주세요.</p>
        ) : (
          <>
            {error && <p role="status" className={s.notice}>새 결과를 불러오지 못했습니다. 잠시 후 자동으로 다시 시도합니다.</p>}
            <TournamentBoard {...data} />
            <p className={cn('text-center text-sm', s.muted)}>결과는 30초마다 새로 불러옵니다.</p>
          </>
        )}
      </div>
    </div>
  );
}
