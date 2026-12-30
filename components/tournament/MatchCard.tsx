'use client';

import { useThemeClass, cn } from '@/lib/cn';
import type { BracketMatch, TournamentParticipant } from '@/lib/constants/tournament';
import { entryName } from '@/lib/tournament/entries';

interface MatchCardProps {
  match: BracketMatch;
  participants: TournamentParticipant[];
  position: { x: number; y: number };
  width: number;
  height: number;
  animationDelay: number;
  isChampionMatch?: boolean;
}

export default function MatchCard({ match, participants, position, width, height, animationDelay, isChampionMatch = false }: MatchCardProps) {
  const themeClass = useThemeClass();
  const isBye = match.status === 'bye';

  const row = (side: 'p1' | 'p2', id: string | null) => {
    const participant = participants.find((p) => p.id === id);
    const isWinner = !isBye && !!id && match.winner_id === id;
    if (!participant) {
      return <div className="flex h-[30px] items-center px-2.5 text-xs text-gray-500 dark:text-slate-400">{isBye ? '부전승' : '미정'}</div>;
    }
    const name = entryName(participant);
    return (
      <div className={cn('flex h-[30px] items-center justify-between gap-2 px-2.5 text-xs', isWinner && themeClass('bg-[#dcfce7]', 'bg-green-50 dark:bg-green-950/40'))}>
        <span title={name} className={cn('truncate', isWinner
          ? themeClass('font-black text-black', 'font-bold text-gray-900 dark:text-slate-100')
          : themeClass('font-bold text-black/70 dark:text-slate-200', 'text-gray-600 dark:text-slate-300'))}>
          {participant.seed_number !== null && `[${participant.seed_number}] `}{name}{isWinner && ' ✓'}
        </span>
        <span className={cn('flex shrink-0 gap-1.5 tabular-nums', isWinner
          ? themeClass('font-black text-black', 'font-bold text-gray-900 dark:text-slate-100')
          : 'text-gray-600 dark:text-slate-300')}>
          {match.score?.map((set, i) => <span key={i}>{set[side]}</span>)}
        </span>
      </div>
    );
  };

  return (
    <foreignObject x={position.x} y={position.y} width={width} height={height}>
      <div
        className={cn(
          'bracket-match-card h-full w-full overflow-hidden',
          themeClass(
            'rounded-[5px] border-2 border-black dark:border-[#f1f3f8] bg-white dark:bg-slate-800',
            'rounded-lg border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800'),
          isChampionMatch && 'bracket-champion',
          isBye && 'opacity-60'
        )}
        style={{ '--card-delay': `${animationDelay}s` } as React.CSSProperties}
      >
        <div className={cn('h-[18px] px-2.5 text-[11px] leading-[18px]', themeClass('bg-[#facc15] font-bold text-black', 'bg-gray-50 dark:bg-slate-900 text-gray-500 dark:text-slate-400'))}>
          {match.match_number}경기{match.court_number ? ` · ${match.court_number}번 코트` : ''}
        </div>
        {row('p1', match.participant1_id)}
        <div className="h-px bg-black/20 dark:bg-slate-700" />
        {row('p2', match.participant2_id)}
      </div>
    </foreignObject>
  );
}
