'use client';

import { useSyncExternalStore } from 'react';
import { useThemeClass } from '@/lib/cn';
import { getKSTComponents, getKSTDateString } from '@/lib/date';
import type { OpenDatesInfo } from '@/lib/openDates';
import { OPEN_DATES_MAX_AGE_MS } from '@/lib/openDatesAge';

const DAY_LABELS = ['일', '월', '화', '수', '목', '금', '토'];

function everyMinute(onChange: () => void) {
  const timer = setInterval(onChange, 60_000);
  document.addEventListener('visibilitychange', onChange);
  return () => {
    clearInterval(timer);
    document.removeEventListener('visibilitychange', onChange);
  };
}

/** 외부 예약 코트의 예약 가능한 날. 공식 사이트가 가능하다고 한 날만 보여주고, 나머지를 마감이라고 하지 않는다. */
export default function OpenDates({ dates, checkedAt }: OpenDatesInfo) {
  const themeClass = useThemeClass();
  // 화면을 열어 둔 동안 값이 오래되거나 자정이 지나는 것을 따라간다. 오래되면 빈 문자열이다.
  const readToday = () => (Date.now() - Date.parse(checkedAt) > OPEN_DATES_MAX_AGE_MS ? '' : getKSTDateString());
  const today = useSyncExternalStore(everyMinute, readToday, readToday);
  if (!today) return null;

  const months = new Map<number, string[]>();
  for (const date of dates.filter((one) => one > today)) {
    const { month } = getKSTComponents(date);
    months.set(month, [...(months.get(month) ?? []), date]);
  }
  const { hours, minutes } = getKSTComponents(checkedAt);
  const subText = themeClass('text-black/70 dark:text-slate-300', 'text-gray-500 dark:text-slate-400');

  return (
    <section
      aria-labelledby="open-dates-title"
      className={`mb-6 p-4 ${themeClass(
        'bg-white dark:bg-slate-800 border-2 border-black dark:border-[#f1f3f8] rounded-[5px] shadow-[3px_3px_0px_0px_#000] dark:shadow-[3px_3px_0px_0px_#f1f3f8]',
        'bg-white dark:bg-slate-800 border border-gray-100 dark:border-slate-700 rounded-2xl',
      )}`}
    >
      <div className="flex items-baseline justify-between gap-2 mb-3">
        <h2 id="open-dates-title" className={themeClass('font-black text-black dark:text-slate-100', 'font-bold text-gray-900 dark:text-slate-100')}>
          예약 가능한 날
        </h2>
        <span className={`text-xs shrink-0 ${subText}`}>
          {String(hours).padStart(2, '0')}:{String(minutes).padStart(2, '0')} 확인
        </span>
      </div>
      {months.size === 0 && (
        <p className={`text-sm break-keep ${subText}`}>내일부터 온라인으로 예약 가능한 날이 없어요.</p>
      )}
      {[...months].map(([month, days]) => (
        <div key={month} className="flex gap-3 mb-3">
          <span className={`text-sm font-bold shrink-0 pt-1 ${themeClass('text-black dark:text-slate-100', 'text-gray-700 dark:text-slate-200')}`}>{month}월</span>
          <ul aria-label={`${month}월`} className="flex flex-wrap gap-1.5">
            {days.map((date) => {
              const { day, weekday } = getKSTComponents(date);
              const isWeekend = weekday === 0 || weekday === 6;
              return (
                <li
                  key={date}
                  className={`px-2 py-1 text-sm ${themeClass(
                    `border-2 border-black rounded-[5px] font-bold text-black ${isWeekend ? 'bg-[#facc15]' : 'bg-[#a3e635]'}`,
                    `rounded-lg font-medium ${isWeekend
                      ? 'bg-amber-100 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200'
                      : 'bg-green-100 dark:bg-green-950/40 text-green-800 dark:text-green-200'}`,
                  )}`}
                >
                  {day}({DAY_LABELS[weekday]})
                </li>
              );
            })}
          </ul>
        </div>
      ))}
      <p className={`text-xs break-keep ${subText}`}>
        {months.size > 0 && '확인한 뒤에 자리가 찰 수 있어요. '}거주지 제한과 마감 시각은 공식 페이지에서 확인하세요.
      </p>
    </section>
  );
}
