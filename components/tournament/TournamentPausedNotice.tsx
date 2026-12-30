'use client';

import { useThemeClass, cn } from '@/lib/cn';

/** TOURNAMENT_CREATION_ENABLED가 false인 동안 만들기·참가자 관리 자리에 표시한다. */
export default function TournamentPausedNotice({ className }: { className?: string }) {
  const themeClass = useThemeClass();

  return (
    <div
      role="status"
      className={cn(
        'p-4 text-center',
        themeClass(
          'bg-[#facc15] border-2 border-black rounded-[5px] text-black',
          'bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 rounded-xl text-amber-900 dark:text-amber-200'
        ),
        className
      )}
    >
      <p className="font-bold">대진표 만들기는 준비 중입니다</p>
      <p className="text-sm mt-1">참가자 등록과 대진 추첨을 고치고 있습니다. 완료되면 다시 열겠습니다.</p>
    </div>
  );
}
