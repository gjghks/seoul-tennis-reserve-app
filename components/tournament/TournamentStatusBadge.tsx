import { cn, useThemeClass } from '@/lib/cn';
import { TOURNAMENT_STATUS_LABELS, type TournamentStatus } from '@/lib/constants/tournament';

const COLORS: Record<TournamentStatus, [neo: string, minimal: string]> = {
  draft: ['bg-gray-300', 'bg-gray-100 dark:bg-slate-700 text-gray-700 dark:text-slate-200'],
  registration: ['bg-gray-300', 'bg-gray-100 dark:bg-slate-700 text-gray-700 dark:text-slate-200'],
  in_progress: ['bg-[#22c55e]', 'bg-green-100 dark:bg-green-950/40 text-green-700 dark:text-green-300'],
  completed: ['bg-[#facc15]', 'bg-yellow-100 dark:bg-yellow-950/40 text-yellow-800 dark:text-yellow-300'],
  cancelled: ['bg-[#ff90e8]', 'bg-red-100 dark:bg-red-950/40 text-red-700 dark:text-red-300'],
};

export default function TournamentStatusBadge({ status }: { status: TournamentStatus }) {
  const themeClass = useThemeClass();
  const [neo, minimal] = COLORS[status];
  return (
    <span className={cn('inline-block px-2 py-0.5 text-xs font-bold rounded', themeClass(`${neo} text-black border-2 border-black`, minimal))}>
      {TOURNAMENT_STATUS_LABELS[status]}
    </span>
  );
}
