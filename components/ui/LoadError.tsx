'use client';

import type { ReactNode } from 'react';
import { useThemeClass, cn } from '@/lib/cn';

export function useLoadErrorButtonClass() {
  const themeClass = useThemeClass();
  return cn(
    'shrink-0 px-3 py-2 text-sm aria-disabled:opacity-40',
    themeClass(
      'border-2 border-black dark:border-[#f1f3f8] rounded-[5px] font-bold text-black dark:text-slate-100 hover:bg-gray-100 dark:hover:bg-slate-700',
      'border border-gray-300 dark:border-slate-600 rounded-lg font-medium text-gray-700 dark:text-slate-200 hover:bg-gray-50 dark:hover:bg-slate-700'
    )
  );
}

interface LoadErrorProps {
  message: string;
  /** 전에 받은 내용 위에 작게 보여줄 때 */
  compact?: boolean;
  isRetrying?: boolean;
  /** 없으면 다시 시도 버튼을 보여주지 않는다. */
  onRetry?: () => void;
  /** 다른 버튼이나 링크 */
  children?: ReactNode;
}

/** 받지 못했을 때의 안내와 다시 시도 버튼. */
export default function LoadError({ message, compact = false, isRetrying = false, onRetry, children }: LoadErrorProps) {
  const themeClass = useThemeClass();
  const buttonClass = useLoadErrorButtonClass();
  return (
    <div
      className={cn(
        compact ? 'mb-4 px-4 py-3 flex items-center justify-between gap-3' : 'px-4 py-12 text-center',
        themeClass(
          'bg-white dark:bg-slate-800 border-2 border-black dark:border-[#f1f3f8] rounded-[5px]',
          'bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-2xl'
        )
      )}
    >
      <p role="alert" className={cn('text-sm break-keep', !compact && 'mb-4', themeClass('font-bold text-black dark:text-slate-100', 'text-gray-700 dark:text-slate-200'))}>
        {message}
      </p>
      <div className={cn('flex gap-2 shrink-0', !compact && 'justify-center')}>
        {/* disabled로 막으면 누른 사람의 초점이 사라진다. */}
        {onRetry && (
          <button type="button" onClick={() => { if (!isRetrying) onRetry(); }} aria-disabled={isRetrying} className={buttonClass}>
            {isRetrying ? '다시 시도 중' : '다시 시도'}
          </button>
        )}
        {children}
      </div>
    </div>
  );
}
