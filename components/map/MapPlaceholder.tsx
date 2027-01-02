'use client';

import { useThemeClass } from '@/lib/cn';

/** 구별 지도와 높이가 같은 자리. 지도가 늦게 오거나 못 와도 아래 목록이 움직이지 않는다. */
export default function MapPlaceholder({ message, className = '' }: { message: string; className?: string }) {
  const themeClass = useThemeClass();
  return (
    <div className={`overflow-hidden ${themeClass('bg-white dark:bg-slate-800 border-2 border-black dark:border-[#f1f3f8] rounded-[5px]', 'bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl')} ${className}`}>
      <div className="h-[400px] flex items-center justify-center p-4 text-center">
        <p className={themeClass('text-black/60 dark:text-slate-400 font-medium', 'text-gray-500 dark:text-slate-400')}>
          {message}
        </p>
      </div>
    </div>
  );
}
