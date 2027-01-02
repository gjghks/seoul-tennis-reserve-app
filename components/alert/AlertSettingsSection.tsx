'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useThemeClass } from '@/lib/cn';
import { useTheme } from '@/contexts/ThemeContext';
import { useToast } from '@/contexts/ToastContext';
import { usePWAInstall } from '@/contexts/PWAInstallContext';
import { useAlertSettings, AlertSetting } from '@/lib/hooks/useAlertSettings';
import { useTennisData } from '@/contexts/TennisDataContext';
import { SLUG_TO_KOREAN } from '@/lib/constants/districts';
import { resolveSavedCourt } from '@/lib/utils/savedCourt';
import type { SeoulService } from '@/lib/seoulApi';
import ListLoadError from '@/components/ui/ListLoadError';
import { usePushSubscription, type TestPushResult } from '@/lib/hooks/usePushSubscription';

const TEST_RESULT: Record<TestPushResult, string> = {
  sent: '시험 알림을 보냈습니다. 오지 않으면 휴대폰의 알림 설정을 확인해주세요',
  gone: '이 기기의 등록이 만료되었습니다. 해제했다가 다시 활성화해주세요',
  limited: '시험 알림을 너무 자주 보냈습니다. 잠시 후 다시 시도해주세요',
  failed: '시험 알림을 보내지 못했습니다. 잠시 후 다시 시도해주세요',
};

function AlertTypeLabel({ type }: { type: AlertSetting['alert_type'] }) {
  if (type === 'favorite_available') return <span>접수 시작</span>;
  return <span>코트 오픈</span>;
}

/** 알림을 누르면 열리는 화면과 보여줄 이름. 저장한 예약이 없어져 같은 시설의 다른 예약을 열면 isOther. */
function resolveAlert(alert: AlertSetting, courts: SeoulService[]): { href: string | null; name: string; isOther: boolean } {
  if (alert.alert_type === 'favorite_available' && alert.district_slug) {
    const current = resolveSavedCourt({
      svcId: alert.target_id,
      name: alert.target_name,
      district: SLUG_TO_KOREAN[alert.district_slug],
      place: alert.place_name,
    }, courts);
    return {
      href: `/${alert.district_slug}/${encodeURIComponent(current?.court.SVCID ?? alert.target_id)}`,
      name: current?.match === 'court' ? current.court.SVCNM : alert.target_name,
      isOther: current?.match === 'facility',
    };
  }
  return { href: alert.alert_type === 'district_available' ? `/${alert.target_id}` : null, name: alert.target_name, isOther: false };
}

export default function AlertSettingsSection() {
  const { isNeoBrutalism } = useTheme();
  const themeClass = useThemeClass();
  const { showToast } = useToast();
  const { courts } = useTennisData();
  const { alerts, isLoading, isValidating, error, removeAlert, mutate } = useAlertSettings();
  const { isSubscribed, permission, isLoading: pushLoading, subscribe, unsubscribe, sendTest } = usePushSubscription();
  const { platform, isInstalled, requestInstall } = usePWAInstall();
  const needsHomeScreenApp = permission === 'unsupported' && platform === 'ios' && !isInstalled;
  const [testing, setTesting] = useState(false);

  const handleTestPush = async () => {
    setTesting(true);
    const result = await sendTest();
    setTesting(false);
    showToast(TEST_RESULT[result], result === 'sent' ? 'success' : 'error');
  };

  const handleTogglePush = async () => {
    if (isSubscribed) {
      const success = await unsubscribe();
      if (success) showToast('푸시 알림이 해제되었습니다', 'info');
      else showToast('푸시 알림을 해제하지 못했습니다. 잠시 후 다시 시도해주세요', 'error');
    } else {
      const success = await subscribe();
      if (success) {
        showToast('푸시 알림이 활성화되었습니다', 'success');
      } else if (permission === 'denied') {
        showToast('알림이 차단되어 있습니다. 브라우저 설정에서 허용해주세요', 'error');
      } else {
        showToast('알림 설정에 실패했습니다. 잠시 후 다시 시도해주세요', 'error');
      }
    }
  };

  const handleRemoveAlert = async (alert: AlertSetting, name: string) => {
    const success = await removeAlert(alert.id).catch(() => false);
    if (success) showToast(`${name} 알림이 삭제되었습니다`, 'info');
    else showToast('알림을 삭제하지 못했습니다. 잠시 후 다시 시도해주세요', 'error');
  };

  return (
    <div className="mb-8">
      <h2 className={`text-lg mb-4 flex items-center gap-2 ${themeClass('font-black text-black dark:text-slate-100 uppercase', 'font-semibold text-gray-900 dark:text-slate-100')}`}>
        {isNeoBrutalism ? '🔔' : (
          <svg className="w-5 h-5 text-green-700 dark:text-green-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
          </svg>
        )}
        알림 설정
      </h2>

      {permission !== 'unsupported' && (
        <div className={`flex items-center justify-between p-4 mb-4 ${
          isNeoBrutalism
            ? 'bg-white dark:bg-slate-800 border-2 border-black dark:border-[#f1f3f8] rounded-[5px] shadow-[3px_3px_0px_0px_#000] dark:shadow-[3px_3px_0px_0px_#f1f3f8]'
            : 'bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700'
        }`}>
          <div>
            <p className={themeClass('font-bold text-black dark:text-slate-100', 'font-medium text-gray-900 dark:text-slate-100')}>
              푸시 알림
            </p>
            <p className={`text-sm ${themeClass('text-black/60 dark:text-slate-400', 'text-gray-500 dark:text-slate-400')}`}>
              {permission === 'denied'
                ? '브라우저 설정에서 알림을 허용해주세요'
                : isSubscribed ? '활성화됨' : '비활성화됨'}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
          {isSubscribed && permission === 'granted' && (
            <button
              type="button"
              onClick={handleTestPush}
              disabled={testing || pushLoading}
              className={themeClass(
                'px-3 py-2 border-2 border-black rounded-[5px] font-bold transition-all bg-white text-black shadow-[2px_2px_0px_0px_#000] hover:translate-x-[2px] hover:translate-y-[2px] hover:shadow-none disabled:opacity-50 disabled:cursor-not-allowed',
                'px-3 py-2 rounded-lg text-sm font-medium transition-colors bg-gray-100 dark:bg-slate-700 text-gray-700 dark:text-slate-200 hover:bg-gray-200 dark:hover:bg-slate-600 disabled:opacity-50 disabled:cursor-not-allowed'
              )}
            >
              시험 알림
            </button>
          )}
          <button
            type="button"
            onClick={handleTogglePush}
            disabled={permission === 'denied' || pushLoading}
            className={themeClass(
              `px-4 py-2 border-2 border-black rounded-[5px] font-bold transition-all ${
                isSubscribed
                  ? 'bg-[#fca5a5] text-black shadow-[2px_2px_0px_0px_#000] hover:translate-x-[2px] hover:translate-y-[2px] hover:shadow-none'
                  : 'bg-[#a3e635] text-black shadow-[2px_2px_0px_0px_#000] hover:translate-x-[2px] hover:translate-y-[2px] hover:shadow-none'
              } disabled:opacity-50 disabled:cursor-not-allowed`,
              `px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
                isSubscribed
                  ? 'bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-900/40'
                  : 'bg-green-50 dark:bg-green-950/40 text-green-700 dark:text-green-300 hover:bg-green-100 dark:hover:bg-green-900/40'
              } disabled:opacity-50 disabled:cursor-not-allowed`
            )}
          >
            {pushLoading ? '처리중...' : isSubscribed ? '해제' : '활성화'}
          </button>
          </div>
        </div>
      )}

      {!pushLoading && !isSubscribed && (needsHomeScreenApp || alerts.some((alert) => alert.enabled)) && (
        <div role="status" className={`p-3 mb-4 text-sm ${themeClass('bg-[#facc15] text-black font-bold border-2 border-black rounded-[5px]', 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 rounded-xl')}`}>
          {permission === 'unsupported'
            ? '이 브라우저는 알림을 받을 수 없습니다. 아이폰은 홈 화면에 추가한 앱에서 열어 주세요.'
            : permission === 'denied'
              ? '아래 알림이 이 기기로는 오지 않습니다. 브라우저 설정에서 이 사이트의 알림을 허용해 주세요.'
              : '아래 알림이 이 기기로는 오지 않습니다. 위에서 푸시 알림을 켜 주세요.'}
          {needsHomeScreenApp && (
            <button type="button" onClick={() => requestInstall()} className="block mt-2 underline underline-offset-2 font-semibold">
              설치 방법 보기
            </button>
          )}
        </div>
      )}

      {error && (
        <ListLoadError what="알림" hasList={alerts.length > 0} isRetrying={isValidating} onRetry={() => { void mutate(); }} />
      )}

      {isLoading ? (
        <div className="space-y-3">
          {[1, 2].map((v) => (
            <div key={`alert-skeleton-${v}`} className={`h-16 ${themeClass('skeleton-neo', 'skeleton !rounded-xl')}`} />
          ))}
        </div>
      ) : alerts.length === 0 ? !error && (
        <div className={`py-8 px-6 text-center ${
          isNeoBrutalism
            ? 'bg-white dark:bg-slate-800 border-2 border-black dark:border-[#f1f3f8] rounded-[5px] shadow-[4px_4px_0px_0px_#000] dark:shadow-[4px_4px_0px_0px_#f1f3f8]'
            : 'bg-white dark:bg-slate-800 rounded-2xl border border-gray-100 dark:border-slate-800'
        }`}>
          <svg
            className={themeClass('w-20 h-20 mx-auto mb-3', 'w-16 h-16 mx-auto mb-3')}
            viewBox="0 0 96 96"
            fill="none"
            aria-hidden="true"
          >
            {/* sound wave rings */}
            <circle
              cx="48" cy="28" r="20"
              className={themeClass('stroke-black/20 stroke-[1.5]', 'stroke-amber-200 stroke-[1]')}
              fill="none"
              style={{ animation: 'bell-ring-wave 3s ease-out infinite', transformOrigin: '48px 28px' }}
            />
            <circle
              cx="48" cy="28" r="14"
              className={themeClass('stroke-black/25 stroke-[1.5]', 'stroke-amber-300 stroke-[1]')}
              fill="none"
              style={{ animation: 'bell-ring-wave 3s ease-out infinite 0.4s', transformOrigin: '48px 28px' }}
            />
            {/* bell body group - swing */}
            <g style={{ animation: 'bell-swing 4s ease-in-out infinite', transformOrigin: '48px 18px' }}>
              {/* bell dome */}
              <path
                d="M32 56h32l-2.8-2.8A4 4 0 0160 50.3V40a12 12 0 00-24 0v10.3a4 4 0 01-1.2 2.9L32 56z"
                className={themeClass('fill-[#facc15] stroke-black stroke-[2.5]', 'fill-amber-400 stroke-amber-500 stroke-[1.5]')}
              />
              {/* bell top knob */}
              <circle
                cx="48" cy="28" r="3"
                className={themeClass('fill-[#facc15] stroke-black stroke-[2]', 'fill-amber-400 stroke-amber-500 stroke-[1.5]')}
              />
              {/* clapper */}
              <circle
                cx="48" cy="62" r="3.5"
                className={themeClass('fill-black', 'fill-amber-600')}
                style={{ animation: 'bell-clapper 4s ease-in-out infinite' }}
              />
            </g>
            {/* notification dot */}
            <circle
              cx="62" cy="30" r="5"
              className={themeClass('fill-[#ef4444] stroke-black stroke-[1.5]', 'fill-red-500 stroke-white stroke-[1.5]')}
              style={{ animation: 'bell-dot-pop 4s ease-out infinite' }}
            />
            {/* sparkle left */}
            <circle
              cx="24" cy="44" r="2"
              className={themeClass('fill-black', 'fill-amber-300')}
              style={{ animation: 'fav-sparkle 3s ease-in-out infinite 0.8s' }}
            />
            {/* sparkle right */}
            <circle
              cx="74" cy="40" r="1.5"
              className={themeClass('fill-black', 'fill-amber-300')}
              style={{ animation: 'fav-sparkle 3s ease-in-out infinite 1.6s' }}
            />
          </svg>
          <p className={themeClass('font-bold text-black dark:text-slate-100', 'text-gray-500 dark:text-slate-400')}>
            설정된 알림이 없습니다
          </p>
          <p className={`text-sm mt-1 ${themeClass('text-black/60 dark:text-slate-400', 'text-gray-500 dark:text-slate-400')}`}>
            코트 상세 페이지에서 알림을 설정해보세요
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {alerts.map((alert) => {
            const { href, name, isOther } = resolveAlert(alert, courts);
            const cardClass = `flex items-center justify-between p-4 ${
              isNeoBrutalism
                ? 'bg-white dark:bg-slate-800 border-2 border-black dark:border-[#f1f3f8] rounded-[5px] shadow-[3px_3px_0px_0px_#000] dark:shadow-[3px_3px_0px_0px_#f1f3f8]'
                : 'bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700'
            }`;
            const content = (
              <>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1">
                    <p className={`truncate ${themeClass('font-bold text-black dark:text-slate-100', 'font-medium text-gray-900 dark:text-slate-100')}`}>
                      {name}
                    </p>
                    {href && (
                      <svg className={`w-4 h-4 shrink-0 ${themeClass('text-black/60 dark:text-slate-400', 'text-gray-300 dark:text-slate-500')}`} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                      </svg>
                    )}
                  </div>
                  <p className={`text-sm ${themeClass('text-black/60 dark:text-slate-400', 'text-gray-500 dark:text-slate-400')}`}>
                    <AlertTypeLabel type={alert.alert_type} />
                    {' · '}
                    {alert.enabled ? '활성' : '비활성'}
                    {isOther && ' · 같은 시설의 다른 예약'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    handleRemoveAlert(alert, name);
                  }}
                  className={`shrink-0 p-2 transition-colors ${themeClass('text-black/60 dark:text-slate-400 hover:text-red-600', 'text-gray-400 dark:text-slate-500 hover:text-red-500')}`}
                  aria-label={`${name} 알림 삭제`}
                >
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                  </svg>
                </button>
              </>
            );

            return href ? (
              <Link key={alert.id} href={href} className={cardClass}>
                {content}
              </Link>
            ) : (
              <div key={alert.id} className={cardClass}>
                {content}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
