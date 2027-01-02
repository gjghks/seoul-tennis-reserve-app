'use client';

import { useState, useEffect, useMemo, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { useTheme } from '@/contexts/ThemeContext';
import { useAuth } from '@/contexts/AuthContext';
import { useThemeClass } from '@/lib/cn';
import { loginUrl } from '@/lib/utils/loginUrl';
import { sanitizeRedirectPath } from '@/lib/utils/sanitizeRedirect';
import { isInAppBrowser, getInAppBrowserName, canOpenExternalBrowser, needsAddressCopy, openInExternalBrowser } from '@/lib/utils/inAppBrowser';

type LoginProvider = 'google' | 'kakao';
type SupabaseProvider = 'google' | 'kakao';

const AUTH_ERROR_MESSAGES: Record<string, string> = {
  access_denied: '로그인이 거부되었습니다. 네트워크 환경에 따라 일시적으로 차단될 수 있으니, 다른 로그인 방법을 시도하거나 잠시 후 다시 시도해주세요.',
  disallowed_useragent: '현재 브라우저에서는 Google 로그인이 지원되지 않습니다. 기본 브라우저(Chrome, Safari 등)에서 열어주세요.',
  auth_error: '로그인 처리 중 문제가 발생했습니다. 다시 시도해주세요.',
  server_error: '서버에 일시적인 문제가 발생했습니다. 잠시 후 다시 시도해주세요.',
  temporarily_unavailable: '로그인 서비스가 일시적으로 이용 불가합니다. 잠시 후 다시 시도해주세요.',
};

const DEFAULT_AUTH_ERROR = '로그인 중 문제가 발생했습니다. 다른 로그인 방법을 시도하거나 잠시 후 다시 시도해주세요.';

function getAuthErrorMessage(errorCode: string | null, errorDescription: string | null): string | null {
  if (!errorCode) return null;
  return AUTH_ERROR_MESSAGES[errorCode] ?? errorDescription ?? DEFAULT_AUTH_ERROR;
}

function LoginContent() {
  const { isNeoBrutalism } = useTheme();
  const themeClass = useThemeClass();
  const { user } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const redirectTo = sanitizeRedirectPath(searchParams.get('redirect'));
  const [loadingProvider, setLoadingProvider] = useState<LoginProvider | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copyMessage, setCopyMessage] = useState('');
  const inAppBrowser = useMemo(() => isInAppBrowser(), []);
  const inAppBrowserName = useMemo(() => getInAppBrowserName(), []);
  const authErrorMessage = useMemo(() => {
    const errorCode = searchParams.get('error');
    const errorDescription = searchParams.get('error_description');
    return getAuthErrorMessage(errorCode, errorDescription);
  }, [searchParams]);

  useEffect(() => {
    if (user) {
      router.replace(redirectTo);
    }
  }, [user, router, redirectTo]);

  // 로그인 회사의 화면에서 뒤로 오면 브라우저가 떠날 때의 화면을 그대로 되살려 버튼이 잠긴 채 남는다.
  useEffect(() => {
    const unlock = (event: PageTransitionEvent) => {
      if (event.persisted) setLoadingProvider(null);
    };
    window.addEventListener('pageshow', unlock);
    return () => window.removeEventListener('pageshow', unlock);
  }, []);

  const handleOAuthLogin = async (displayProvider: LoginProvider, supabaseProvider: SupabaseProvider, scopes?: string) => {
    setLoadingProvider(displayProvider);
    setError(null);

    localStorage.setItem('current_login_provider', displayProvider);

    if (redirectTo && redirectTo !== '/') {
      localStorage.setItem('auth_redirect', redirectTo);
    } else if (!searchParams.has('error')) {
      // 그만둔 로그인이 남긴 화면으로 가지 않게 지운다. 실패하고 돌아온 주소에는 redirect가 없으므로 그때는 남긴다.
      localStorage.removeItem('auth_redirect');
    }

    const callbackUrl = new URL('/auth/callback', window.location.origin);

    const { error } = await supabase.auth.signInWithOAuth({
      provider: supabaseProvider,
      options: {
        redirectTo: callbackUrl.toString(),
        scopes: scopes,
        ...(supabaseProvider === 'kakao' && {
          queryParams: { prompt: 'login' },
        }),
      },
    });

    if (error) {
      setError(error.message);
      setLoadingProvider(null);
    }
  };

  // 지금 주소에는 지난 로그인의 오류가 남아 있을 수 있어, 돌아갈 화면만 담아 새로 만든다.
  const loginAddress = () => `${window.location.origin}${loginUrl(redirectTo)}`;

  const handleCopyAddress = async () => {
    try {
      await navigator.clipboard.writeText(loginAddress());
      setCopyMessage('주소를 복사했습니다');
    } catch {
      setCopyMessage('복사하지 못했습니다. 위 주소를 길게 눌러 복사해 주세요');
    }
  };

  const inAppButtonClass = themeClass(
    'w-full py-2 bg-amber-900 text-white text-sm font-black border-2 border-black dark:border-[#f1f3f8] rounded-[5px] shadow-[2px_2px_0px_0px_#000] dark:shadow-[2px_2px_0px_0px_#f1f3f8] hover:translate-x-[2px] hover:translate-y-[2px] hover:shadow-none transition-all',
    'w-full py-2 bg-amber-700 text-white text-sm font-semibold rounded-lg hover:bg-amber-800 transition-colors'
  );

  const handleGoogleLogin = () => handleOAuthLogin('google', 'google');
  const handleKakaoLogin = () => handleOAuthLogin('kakao', 'kakao');

  return (
    <div className={`min-h-screen flex items-center justify-center p-4 scrollbar-hide ${themeClass('bg-nb-bg', 'bg-gray-50 dark:bg-slate-900')}`}>
      <div className={themeClass('w-full max-w-md bg-white dark:bg-slate-900 border-[3px] border-black dark:border-[#f1f3f8] rounded-[5px] shadow-[8px_8px_0px_0px_#000] dark:shadow-[8px_8px_0px_0px_#f1f3f8] p-8', 'w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl shadow-lg p-8 border border-gray-100 dark:border-slate-800')}>
        {/* Tennis court welcome illustration */}
        <svg className={themeClass('w-20 h-20 mx-auto mb-4', 'w-16 h-16 mx-auto mb-4')} viewBox="0 0 96 96" fill="none" aria-hidden="true">
          <g style={{ animation: 'gentle-float 3s ease-in-out infinite' }}>
            {/* court outline */}
            <rect x="24" y="28" width="48" height="40" rx="2" className={themeClass('fill-[#a3e635]/20 stroke-black stroke-[2.5]', 'fill-green-100 stroke-green-400 stroke-[1.5]')} />
            {/* center line */}
            <line x1="48" y1="28" x2="48" y2="68" className={themeClass('stroke-black stroke-[1.5]', 'stroke-green-300 stroke-[1]')} />
            {/* net line */}
            <line x1="24" y1="48" x2="72" y2="48" className={themeClass('stroke-black stroke-[2]', 'stroke-green-400 stroke-[1.5]')} strokeDasharray="4 3" />
            {/* tennis ball */}
            <circle cx="56" cy="40" r="7" className={themeClass('fill-[#a3e635] stroke-black stroke-[2]', 'fill-green-300 stroke-green-500 stroke-[1.5]')} />
            <path d="M49 40 C52.85 40 56 36.85 56 33" fill="none" strokeLinecap="round" className={themeClass('stroke-black stroke-[1.5]', 'stroke-green-500 stroke-[1]')} />
            <path d="M63 40 C59.15 40 56 43.15 56 47" fill="none" strokeLinecap="round" className={themeClass('stroke-black stroke-[1.5]', 'stroke-green-500 stroke-[1]')} />
            {/* racket */}
            <ellipse cx="36" cy="56" rx="6" ry="8" className={themeClass('fill-none stroke-black stroke-[2]', 'fill-none stroke-green-400 stroke-[1.5]')} transform="rotate(-20 36 56)" />
            <line x1="33" y1="63" x2="28" y2="74" className={themeClass('stroke-black stroke-[2]', 'stroke-green-400 stroke-[1.5]')} strokeLinecap="round" />
          </g>
          {/* sparkle dots */}
          <circle cx="16" cy="24" r="2.5" className={themeClass('fill-black', 'fill-green-400')} style={{ animation: 'fav-sparkle 2.5s ease-in-out infinite', animationDelay: '0s' }} />
          <circle cx="82" cy="32" r="2" className={themeClass('fill-black', 'fill-green-400')} style={{ animation: 'fav-sparkle 2.5s ease-in-out infinite', animationDelay: '0.7s' }} />
          <path d="M78 68 Q78 72 82 72 Q78 72 78 76 Q78 72 74 72 Q78 72 78 68 Z" className={themeClass('fill-black', 'fill-green-300')} style={{ animation: 'fav-sparkle 2.5s ease-in-out infinite', animationDelay: '0.3s' }} />
        </svg>
        <h1 className={`text-2xl mb-2 text-center ${themeClass('font-black text-black dark:text-slate-100 uppercase', 'font-bold text-gray-900 dark:text-slate-100')}`}>
          {isNeoBrutalism ? '🎾 로그인' : '로그인'}
        </h1>
        <p className={`text-center mb-8 ${themeClass('text-black/60 dark:text-slate-400 font-medium', 'text-gray-500 dark:text-slate-400')}`}>
          소셜 계정으로 간편하게 로그인하세요
        </p>

        {inAppBrowser && (
          <div
            className={themeClass(
              'bg-amber-100 dark:bg-amber-950/40 border-2 border-black dark:border-[#f1f3f8] text-amber-900 dark:text-amber-300 font-bold p-4 rounded-[5px] mb-6',
              'bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/50 text-amber-800 dark:text-amber-300 p-4 rounded-lg mb-6'
            )}
          >
            <p className="text-sm font-semibold mb-1">
              {inAppBrowserName
                ? `${inAppBrowserName} 앱 내 브라우저를 사용 중입니다`
                : '앱 내 브라우저를 사용 중입니다'}
            </p>
            <p className="text-xs opacity-80 mb-3">
              Google 로그인은 Chrome, Safari 등 기본 브라우저에서만 가능합니다. 카카오 로그인은 그대로 이용 가능합니다.
            </p>
            {canOpenExternalBrowser() && (
              <button
                type="button"
                onClick={() => openInExternalBrowser(loginAddress())}
                className={inAppButtonClass}
              >
                기본 브라우저에서 열기
              </button>
            )}
            {needsAddressCopy() && (
              <div className={canOpenExternalBrowser() ? 'mt-3' : ''}>
                <p className="text-xs mb-2">
                  아래 주소를 복사해 Safari 주소창에 붙여 넣어 주세요.
                </p>
                <p className="text-xs mb-2 break-all select-all">{loginAddress()}</p>
                <button type="button" onClick={handleCopyAddress} className={inAppButtonClass}>
                  로그인 주소 복사
                </button>
                {copyMessage && <p role="status" className="text-xs mt-2">{copyMessage}</p>}
              </div>
            )}
          </div>
        )}

        {(error || authErrorMessage) && (
          <div
            role="alert"
            aria-live="assertive"
            className={themeClass('bg-red-100 dark:bg-red-950/40 border-2 border-black dark:border-[#f1f3f8] text-red-700 dark:text-red-300 font-bold p-4 rounded-[5px] mb-6 text-center', 'bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/50 text-red-600 dark:text-red-300 p-4 rounded-lg mb-6 text-center')}
          >
            {error || authErrorMessage}
          </div>
        )}

        <div className="flex flex-col gap-3">
          <button
            type="button"
            onClick={handleKakaoLogin}
            disabled={loadingProvider !== null}
            className={themeClass('w-full py-4 bg-[#FEE500] text-[#191919] font-black uppercase border-[3px] border-black rounded-[5px] shadow-[4px_4px_0px_0px_#000] hover:translate-x-[4px] hover:translate-y-[4px] hover:shadow-none transition-all disabled:opacity-50 flex items-center justify-center gap-3', 'w-full py-4 bg-[#FEE500] text-[#191919] font-semibold rounded-lg hover:bg-[#FDD800] transition-colors disabled:opacity-50 flex items-center justify-center gap-3 shadow-sm')}
          >
            <svg className="w-5 h-5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M12 3C6.477 3 2 6.463 2 10.691c0 2.734 1.8 5.129 4.503 6.47-.177.637-.64 2.309-.732 2.665-.114.442.162.436.341.317.14-.093 2.238-1.519 3.147-2.138.553.08 1.123.122 1.704.122 5.523 0 10-3.463 10-7.737C22 6.463 17.523 3 12 3z" />
            </svg>
            {loadingProvider === 'kakao' ? '로그인 중...' : '카카오로 계속하기'}
          </button>

          <button
            type="button"
            onClick={handleGoogleLogin}
            disabled={loadingProvider !== null || inAppBrowser}
            className={themeClass('w-full py-4 bg-white dark:bg-slate-800 text-black dark:text-slate-100 font-black uppercase border-[3px] border-black dark:border-[#f1f3f8] rounded-[5px] shadow-[4px_4px_0px_0px_#000] dark:shadow-[4px_4px_0px_0px_#f1f3f8] hover:translate-x-[4px] hover:translate-y-[4px] hover:shadow-none transition-all disabled:opacity-50 flex items-center justify-center gap-3', 'w-full py-4 bg-white dark:bg-slate-800 text-gray-700 dark:text-slate-200 font-semibold rounded-lg border border-gray-300 dark:border-slate-700 hover:bg-gray-50 dark:hover:bg-slate-700 transition-colors disabled:opacity-50 flex items-center justify-center gap-3 shadow-sm')}
          >
            <svg className="w-5 h-5" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
              />
              <path
                fill="#34A853"
                d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
              />
              <path
                fill="#FBBC05"
                d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
              />
              <path
                fill="#EA4335"
                d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
              />
            </svg>
            {inAppBrowser ? '기본 브라우저에서 이용 가능' : loadingProvider === 'google' ? '로그인 중...' : 'Google로 계속하기'}
          </button>

        </div>

        <div className={themeClass(
          'bg-gray-100 dark:bg-slate-800 border-2 border-black/15 rounded-[5px] p-3 mt-6',
          'bg-gray-50 dark:bg-slate-900 border border-gray-200 dark:border-slate-700 rounded-lg p-3 mt-6'
        )}>
          <p className={`text-xs text-center ${themeClass('text-black/60 dark:text-slate-400 font-medium', 'text-gray-500 dark:text-slate-400')}`}>
            서울시 공공서비스 예약 시 서울시 통합회원 로그인이 필요합니다.{' '}
            <Link
              href="/guide/reservation"
              className={`underline underline-offset-2 ${themeClass('hover:text-black/80 dark:hover:text-slate-200', 'hover:text-gray-700 dark:hover:text-slate-200')}`}
            >
              예약 가이드 보기
            </Link>
          </p>
        </div>

        <p className={`text-center text-xs mt-4 ${themeClass('text-black/60 dark:text-slate-400 font-medium', 'text-gray-600 dark:text-slate-400')}`}>
          로그인 시 <Link href="/terms" className="underline">이용약관</Link> 및 <Link href="/privacy" className="underline">개인정보처리방침</Link>에 동의하게 됩니다.
        </p>
      </div>
    </div>
  );
}

export default function Login() {
  return (
    <Suspense fallback={<LoginFallback />}>
      <LoginContent />
    </Suspense>
  );
}

function LoginFallback() {
  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-gray-50 dark:bg-slate-900" aria-busy="true">
      <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl shadow-lg p-8 border border-gray-100 dark:border-slate-800 skeleton">
        <span className="sr-only">로그인 페이지 로딩 중</span>
        <div className="h-8 bg-gray-200 dark:bg-slate-700 rounded w-32 mx-auto mb-2" />
        <div className="h-4 bg-gray-200 dark:bg-slate-700 rounded w-48 mx-auto mb-8" />
        <div className="space-y-3">
          <div className="h-14 bg-gray-200 dark:bg-slate-700 rounded-lg" />
          <div className="h-14 bg-gray-200 dark:bg-slate-700 rounded-lg" />
        </div>
      </div>
    </div>
  );
}
