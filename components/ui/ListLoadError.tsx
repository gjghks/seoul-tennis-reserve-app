'use client';

import { useThemeClass, cn } from '@/lib/cn';

interface ListLoadErrorProps {
  /** 불러오던 것. 예: '매칭 글' */
  what: string;
  /** 전에 받은 목록이 화면에 남아 있는지 */
  hasList: boolean;
  isRetrying: boolean;
  onRetry: () => void;
  /** 첫 쪽이 아닐 때 첫 쪽으로 돌아가기 */
  onFirstPage?: () => void;
}

/** 목록을 받지 못했을 때의 안내. 전에 받은 목록이 있으면 그 위에 작게 보여준다. */
export default function ListLoadError({ what, hasList, isRetrying, onRetry, onFirstPage }: ListLoadErrorProps) {
  const themeClass = useThemeClass();
  const buttonClass = cn(
    'shrink-0 px-3 py-2 text-sm aria-disabled:opacity-40',
    themeClass(
      'border-2 border-black dark:border-[#f1f3f8] rounded-[5px] font-bold text-black dark:text-slate-100 hover:bg-gray-100 dark:hover:bg-slate-700',
      'border border-gray-300 dark:border-slate-600 rounded-lg font-medium text-gray-700 dark:text-slate-200 hover:bg-gray-50 dark:hover:bg-slate-700'
    )
  );
  return (
    <div
      className={cn(
        hasList ? 'mb-4 px-4 py-3 flex items-center justify-between gap-3' : 'px-4 py-12 text-center',
        themeClass(
          'bg-white dark:bg-slate-800 border-2 border-black dark:border-[#f1f3f8] rounded-[5px]',
          'bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-2xl'
        )
      )}
    >
      <p role="alert" className={cn('text-sm break-keep', !hasList && 'mb-4', themeClass('font-bold text-black dark:text-slate-100', 'text-gray-700 dark:text-slate-200'))}>
        {hasList
          ? '새로고침하지 못했습니다. 아래는 전에 받은 목록입니다.'
          : `${what} 목록을 불러오지 못했습니다. 잠시 후 다시 시도해주세요.`}
      </p>
      <div className={cn('flex gap-2 shrink-0', !hasList && 'justify-center')}>
        {/* disabled로 막으면 누른 사람의 초점이 사라진다. */}
        <button type="button" onClick={() => { if (!isRetrying) onRetry(); }} aria-disabled={isRetrying} className={buttonClass}>
          {isRetrying ? '다시 시도 중' : '다시 시도'}
        </button>
        {!hasList && onFirstPage && (
          <button type="button" onClick={onFirstPage} className={buttonClass}>첫 페이지로</button>
        )}
      </div>
    </div>
  );
}
