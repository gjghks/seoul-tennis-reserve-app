'use client';

import Link from 'next/link';
import { useThemeClass } from '@/lib/cn';
import { formatKST } from '@/lib/date';

/** @param checkedAt 공식 예약 페이지에서 상태를 확인한 시각 */
export default function ReservationNotice({ checkedAt }: { checkedAt?: string }) {
  const themeClass = useThemeClass();

  return (
    <p className={themeClass(
      'text-xs text-black/60 dark:text-slate-400 font-medium text-center mt-2',
      'text-xs text-gray-500 dark:text-slate-400 text-center mt-2'
    )}>
      예약 시 서울시 통합회원 로그인 필요{' '}
      <Link
        href="/guide/reservation"
        className={themeClass(
          'underline underline-offset-2 hover:text-black/80 dark:hover:text-slate-200',
          'underline underline-offset-2 hover:text-gray-700 dark:hover:text-slate-200'
        )}
      >
        예약 가이드
      </Link>
      <br />
      {checkedAt
        ? `${formatKST(checkedAt, { hour: '2-digit', minute: '2-digit' })}에 공식 예약 페이지에서 확인한 상태입니다`
        : '남은 자리는 서울시 자료가 하루 두 번만 바뀌어 실제와 다를 수 있습니다'}
    </p>
  );
}
