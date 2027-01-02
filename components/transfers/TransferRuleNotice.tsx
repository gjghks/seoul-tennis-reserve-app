'use client';

import { useThemeClass, cn } from '@/lib/cn';

interface TransferRuleNoticeProps {
  className?: string;
}

/** 공공 테니스장 공식 안내문의 양도 금지 규정을 알린다. 제한 기간과 방식은 코트마다 달라 구체적으로 적지 않는다. */
export default function TransferRuleNotice({ className }: TransferRuleNoticeProps) {
  const themeClass = useThemeClass();

  return (
    <div
      role="note"
      className={cn(
        'p-4 rounded-lg text-sm leading-relaxed',
        themeClass(
          'bg-yellow-50 dark:bg-yellow-950/30 border-2 border-black dark:border-[#f1f3f8] text-black dark:text-slate-100',
          'bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 text-gray-700 dark:text-slate-300'
        ),
        className
      )}
    >
      <p className="font-bold mb-1">양도 전에 코트 규정을 먼저 확인해주세요.</p>
      <p>
        예약 양도를 금지하는 공공 테니스장이 많습니다. 이런 곳에서는 양도하거나 양도글을 올린 예약자의 이용이 제한될 수 있고,
        현장에서 예약자 본인인지 확인해 양도받은 분의 입장을 거부할 수 있습니다. 코트의 공식 예약 안내문을 확인하고,
        양도를 금지하는 곳이면 예약 사이트에서 취소해주세요.
      </p>
    </div>
  );
}
