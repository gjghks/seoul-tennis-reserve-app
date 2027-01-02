'use client';

import { useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { usePWAInstall } from '@/contexts/PWAInstallContext';
import { useThemeClass } from '@/lib/cn';
import { usePushSubscription } from '@/lib/hooks/usePushSubscription';
import { useAlertSettings } from '@/lib/hooks/useAlertSettings';
import { SLUG_TO_KOREAN } from '@/lib/constants/districts';
import { sameCourt } from '@/lib/utils/savedCourt';
import type { SeoulService } from '@/lib/seoulApi';
import LoginPrompt from '@/components/auth/LoginPrompt';
import Spinner from '@/components/ui/Spinner';

interface CourtAlertButtonProps {
  court: SeoulService;
  districtSlug?: string;
  className?: string;
}

export default function CourtAlertButton({ court, districtSlug, className = '' }: CourtAlertButtonProps) {
  const { user, loading: authLoading } = useAuth();
  const themeClass = useThemeClass();
  const { showToast } = useToast();
  const { platform, isInstalled, requestInstall } = usePWAInstall();
  const { isSubscribed, permission, subscribe: subscribePush } = usePushSubscription();
  const { alerts, isLoaded, isLoading, setAlert, mutate } = useAlertSettings();
  const [loading, setLoading] = useState(false);
  const [showLoginPrompt, setShowLoginPrompt] = useState(false);

  // 지난 회차에 켠 알림도 같은 코트면 켜진 것으로 본다.
  const courtAlerts = alerts.filter((a) => a.alert_type === 'favorite_available' && sameCourt({
    svcId: a.target_id,
    name: a.target_name,
    district: a.district_slug ? SLUG_TO_KOREAN[a.district_slug] : '',
    place: a.place_name,
  }, court));
  const alertOn = courtAlerts.some((a) => a.enabled);

  const handleClick = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    if (!user) {
      setShowLoginPrompt(true);
      return;
    }

    // 지금 상태를 모르면 켜야 할지 꺼야 할지 정할 수 없다.
    if (!isLoaded) {
      showToast('알림 상태를 불러오지 못했습니다. 잠시 후 다시 시도해주세요', 'error');
      setLoading(true);
      await mutate();
      setLoading(false);
      return;
    }

    // 끌 때는 이 기기의 푸시 구독이 필요 없다.
    if (!alertOn && permission === 'unsupported') {
      if (platform === 'ios' && !isInstalled) {
        requestInstall('아이폰·아이패드는 홈 화면에 추가한 앱에서 알림을 받을 수 있습니다. 추가한 앱에서 다시 켜 주세요.');
      } else {
        showToast('이 브라우저는 알림을 지원하지 않습니다', 'error');
      }
      return;
    }

    if (!alertOn && permission === 'denied') {
      showToast('알림이 차단되어 있습니다. 브라우저 설정에서 허용해주세요', 'error');
      return;
    }

    setLoading(true);
    try {
      if (!alertOn && !isSubscribed) {
        const subscribed = await subscribePush();
        if (!subscribed) {
          // permission은 권한을 묻기 전의 값이라 지금 값을 읽는다.
          showToast(Notification.permission === 'granted'
            ? '알림 설정에 실패했습니다. 잠시 후 다시 시도해주세요'
            : '알림 권한을 허용해주세요', 'error');
          return;
        }
      }

      const targetIds = alertOn
        ? courtAlerts.filter((a) => a.enabled).map((a) => a.target_id)
        : [courtAlerts[0]?.target_id ?? court.SVCID];
      let success = true;
      for (const targetId of targetIds) {
        success = (await setAlert(!alertOn, 'favorite_available', targetId, court.SVCNM, districtSlug, court.PLACENM)) && success;
      }
      if (success) {
        showToast(
          alertOn ? '접수 알림이 해제되었습니다' : '예약할 수 있게 되거나 다음 회차가 열리면 알려드립니다',
          alertOn ? 'info' : 'success'
        );
      } else {
        showToast('알림을 저장하지 못했습니다. 잠시 후 다시 시도해주세요', 'error');
      }
    } catch {
      showToast('오류가 발생했습니다', 'error');
    } finally {
      setLoading(false);
    }
  };

  if (authLoading) {
    return <div className={`w-8 h-8 ${themeClass('skeleton-neo', 'skeleton rounded-lg')} ${className}`} />;
  }

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        disabled={loading || isLoading}
        aria-label={alertOn ? '접수 알림 해제' : '접수 시작 알림 받기'}
        aria-pressed={alertOn}
        className={themeClass(
          `flex items-center gap-2 px-3 py-2 border-2 border-black dark:border-[#f1f3f8] rounded-[5px] transition-all active:duration-0 font-bold ${
            alertOn
              ? 'bg-[#facc15] text-black shadow-[3px_3px_0px_0px_#000]'
              : 'bg-white text-black shadow-[3px_3px_0px_0px_#000] dark:shadow-[3px_3px_0px_0px_#f1f3f8] active:bg-[#facc15]'
          } ${loading ? 'cursor-not-allowed' : 'active:translate-x-[3px] active:translate-y-[3px] active:shadow-none'} ${className}`,
          `flex items-center gap-2 px-3 py-2 rounded-lg transition-all active:duration-0 ${
            alertOn
              ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-300'
              : 'bg-gray-100 dark:bg-slate-800 text-gray-500 dark:text-slate-400 active:text-amber-600'
          } ${loading ? 'cursor-not-allowed' : 'active:bg-amber-50 dark:active:bg-amber-950/40'} ${className}`
        )}
      >
        {loading ? (
          <Spinner />
        ) : (
          <svg
            className="w-5 h-5"
            fill={alertOn ? 'currentColor' : 'none'}
            stroke="currentColor"
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"
            />
          </svg>
        )}
      </button>

      <LoginPrompt
        isOpen={showLoginPrompt}
        onClose={() => setShowLoginPrompt(false)}
        message="접수 알림을 받으려면 로그인해주세요."
      />
    </>
  );
}
