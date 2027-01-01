'use client';

import { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { useThemeClass } from '@/lib/cn';
import { usePushSubscription } from '@/lib/hooks/usePushSubscription';
import { forgetPushResume, needsPushResume, syncPushSubscription } from '@/lib/pushSubscriptionSync';

/**
 * 로그인한 회원의 푸시 등록을 맞춘다. 알림을 켠 채 로그아웃했던 회원이면 다시 켜고,
 * 브라우저가 허락하지 않아 자동으로 켜지 못했을 때만 버튼을 보여 준다.
 */
export default function PushResume() {
  const themeClass = useThemeClass();
  const { user } = useAuth();
  const { showToast } = useToast();
  const { isSubscribed, permission, isLoading, subscribe } = usePushSubscription();
  const userId = user?.id;
  const [pausedUser, setPausedUser] = useState<string | null>(null);

  useEffect(() => {
    if (!userId) return;
    let active = true;
    void syncPushSubscription(userId).then(() => {
      if (active) setPausedUser(needsPushResume(userId) ? userId : null);
    });
    return () => { active = false; };
  }, [userId]);

  if (!userId || pausedUser !== userId || isSubscribed || permission === 'denied' || permission === 'unsupported') return null;

  const handleResume = async () => {
    if (await subscribe()) {
      setPausedUser(null);
      showToast('푸시 알림이 활성화되었습니다', 'success');
    } else {
      showToast('푸시 알림 활성화에 실패했습니다', 'error');
    }
  };

  const handleClose = () => {
    forgetPushResume(userId);
    setPausedUser(null);
  };

  return (
    <div role="status" className={themeClass(
      'bg-[#fef3c7] border-b-[3px] border-black',
      'bg-amber-50 dark:bg-slate-800 border-b border-amber-200 dark:border-slate-700'
    )}>
      <div className="max-w-3xl mx-auto flex items-center gap-3 px-4 py-2">
        <p className={`flex-1 min-w-0 text-sm break-keep ${themeClass('text-black font-bold', 'text-gray-800 dark:text-slate-200')}`}>
          로그아웃하면서 푸시 알림이 꺼졌어요
        </p>
        <button
          type="button"
          onClick={handleResume}
          disabled={isLoading}
          className={`shrink-0 px-3 py-2 text-sm disabled:opacity-50 ${themeClass(
            'bg-black text-white font-bold rounded-[5px]',
            'bg-green-600 text-white font-medium rounded-lg hover:bg-green-700 transition-colors'
          )}`}
        >
          다시 켜기
        </button>
        <button
          type="button"
          onClick={handleClose}
          aria-label="닫기"
          className={`shrink-0 p-2 ${themeClass('text-black/60 hover:text-black', 'text-gray-500 dark:text-slate-400 hover:text-gray-700 dark:hover:text-slate-200')}`}
        >
          <svg viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4" aria-hidden="true">
            <path d="M6.28 5.22a.75.75 0 00-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 101.06 1.06L10 11.06l3.72 3.72a.75.75 0 101.06-1.06L11.06 10l3.72-3.72a.75.75 0 00-1.06-1.06L10 8.94 6.28 5.22z" />
          </svg>
        </button>
      </div>
    </div>
  );
}
