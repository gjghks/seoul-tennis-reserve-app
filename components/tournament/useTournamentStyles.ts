import { cn, useThemeClass } from '@/lib/cn';

/** 대회 화면들이 함께 쓰는 두 테마의 기본 모양. */
export function useTournamentStyles() {
  const t = useThemeClass();
  const button = 'min-h-11 px-4 py-2 text-sm transition-colors disabled:opacity-50 disabled:cursor-not-allowed';
  const neo = 'border-2 border-black rounded-[5px] font-black text-black';
  return {
    t,
    card: cn('p-4 sm:p-6', t(
      'bg-white dark:bg-slate-800 border-2 border-black dark:border-[#f1f3f8] rounded-[5px] shadow-[4px_4px_0px_0px_#000] dark:shadow-[4px_4px_0px_0px_#f1f3f8]',
      'bg-white dark:bg-slate-800 rounded-2xl border border-gray-100 dark:border-slate-700 shadow-sm')),
    title: t('font-black text-black dark:text-slate-100', 'font-bold text-gray-900 dark:text-slate-100'),
    text: t('font-bold text-black dark:text-slate-100', 'text-gray-800 dark:text-slate-200'),
    muted: t('font-bold text-black/60 dark:text-slate-400', 'text-gray-500 dark:text-slate-400'),
    row: t(
      'bg-gray-50 dark:bg-slate-900 border-2 border-black dark:border-[#f1f3f8] rounded-[5px]',
      'bg-gray-50 dark:bg-slate-900 border border-gray-200 dark:border-slate-700 rounded-lg'),
    input: cn('px-3 py-2 text-base outline-none', t(
      'bg-white dark:bg-slate-900 border-2 border-black dark:border-[#f1f3f8] rounded-[5px] font-bold text-black dark:text-slate-100',
      'bg-white dark:bg-slate-900 border border-gray-300 dark:border-slate-700 rounded-lg text-gray-900 dark:text-slate-100 focus:ring-2 focus:ring-green-500')),
    primary: cn(button, t(`bg-[#22c55e] ${neo}`, 'bg-green-600 rounded-lg font-bold text-white hover:bg-green-700')),
    plain: cn(button, t(
      'bg-white dark:bg-slate-900 border-2 border-black dark:border-[#f1f3f8] rounded-[5px] font-black text-black dark:text-slate-100',
      'bg-white dark:bg-slate-900 border border-gray-300 dark:border-slate-700 rounded-lg font-bold text-gray-700 dark:text-slate-200 hover:bg-gray-50 dark:hover:bg-slate-800')),
    danger: cn(button, t(
      'bg-white dark:bg-slate-900 border-2 border-red-600 rounded-[5px] font-black text-red-600 dark:text-red-400',
      'bg-white dark:bg-slate-900 border border-red-300 dark:border-red-900 rounded-lg font-bold text-red-600 dark:text-red-400')),
    notice: cn('p-3 text-sm', t(
      'bg-[#fff7ed] dark:bg-amber-950/40 border-2 border-black dark:border-[#f1f3f8] rounded-[5px] font-bold text-black dark:text-amber-200',
      'bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/50 rounded-lg text-amber-800 dark:text-amber-300')),
  };
}
