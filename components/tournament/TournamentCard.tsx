'use client';

import Link from 'next/link';
import { useThemeClass, cn } from '@/lib/cn';
import { formatKST } from '@/lib/date';
import { TOURNAMENT_MATCH_TYPE_LABELS, type Tournament } from '@/lib/constants/tournament';
import { entryUnit } from '@/lib/tournament/entries';
import TournamentStatusBadge from './TournamentStatusBadge';

interface TournamentCardProps {
  tournament: Tournament & { participant_count: number };
}

export default function TournamentCard({ tournament }: TournamentCardProps) {
  const themeClass = useThemeClass();

  const dateLabel = tournament.play_date
    ? formatKST(tournament.play_date, {
        month: 'numeric',
        day: 'numeric',
      })
    : '날짜 미정';

  return (
    <Link href={`/tournaments/${tournament.id}`} className="block">
      <article
        className={cn(
          'relative overflow-hidden transition-all p-5',
          themeClass(
            'bg-white dark:bg-slate-800 border-2 border-black dark:border-[#f1f3f8] rounded-[5px] shadow-[4px_4px_0px_0px_#000] dark:shadow-[4px_4px_0px_0px_#f1f3f8] hover:translate-x-[2px] hover:translate-y-[2px] hover:shadow-[2px_2px_0px_0px_#000] dark:hover:shadow-[2px_2px_0px_0px_#f1f3f8]',
            'bg-white dark:bg-slate-800 rounded-2xl border border-gray-100 dark:border-slate-700 shadow-sm hover:shadow-md hover:-translate-y-1'
          )
        )}
      >
        <div className="flex justify-between items-start gap-2 mb-3">
          <div className="flex flex-wrap items-center gap-2">
            <TournamentStatusBadge status={tournament.status} />
            <span
              className={cn(
                'px-2 py-0.5 text-xs font-bold rounded',
                themeClass('bg-black text-white', 'bg-gray-100 dark:bg-slate-700 text-gray-700 dark:text-slate-200')
              )}
            >
              {TOURNAMENT_MATCH_TYPE_LABELS[tournament.match_type]}
            </span>
          </div>
          <span className={cn('text-xs', themeClass('font-bold text-black/50 dark:text-slate-400', 'text-gray-500 dark:text-slate-400'))}>{dateLabel}</span>
        </div>

        <h3 className={cn('text-lg mb-3 line-clamp-1', themeClass('font-black text-black dark:text-slate-100', 'font-bold text-gray-900 dark:text-slate-100'))}>{tournament.title}</h3>

        <div className={cn('pt-3 border-t flex items-center justify-between', themeClass('border-black/10 dark:border-slate-700', 'border-gray-100 dark:border-slate-700'))}>
          <span className={cn('text-sm', themeClass('font-bold text-black/70 dark:text-slate-300', 'font-medium text-gray-600 dark:text-slate-400'))}>
            {tournament.district || '지역 미정'}
          </span>
          <span className={cn('text-sm font-bold', themeClass('text-black dark:text-slate-100', 'text-gray-700 dark:text-slate-200'))}>
            참가 {tournament.participant_count}{tournament.status === 'cancelled' && tournament.match_type === 'random_doubles' ? '' : tournament.status === 'draft' ? entryUnit(tournament.match_type) : tournament.match_type === 'singles' ? '명' : '팀'}
          </span>
        </div>
      </article>
    </Link>
  );
}
