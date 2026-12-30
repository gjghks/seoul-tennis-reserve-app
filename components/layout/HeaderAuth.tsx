'use client';

import Link from 'next/link';
import { useRouter, usePathname } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { useThemeClass } from '@/lib/cn';
import { ProviderIcon } from '@/components/auth/ProviderBadge';

export default function HeaderAuth() {
  const { user, loading, signOut } = useAuth();
  const themeClass = useThemeClass();
  const { showToast } = useToast();
  const router = useRouter();
  const pathname = usePathname();
  const loginUrl = pathname === '/' ? '/login' : `/login?redirect=${encodeURIComponent(pathname)}`;

  const handleSignOut = async () => {
    try {
      await signOut();
      router.refresh();
    } catch {
      showToast('로그아웃하지 못했습니다. 연결 상태를 확인한 뒤 다시 시도해주세요.', 'error');
    }
  };

  if (loading) {
    return <div className="w-16 h-8 skeleton rounded" />;
  }

  if (user) {
    return (
      <>
        <Link
          href="/my"
          className={`px-3 py-1.5 text-sm transition-colors inline-flex items-center gap-1.5 ${themeClass('text-black font-bold hover:underline underline-offset-4', 'text-gray-600 dark:text-slate-400 hover:text-green-700')}`}
        >
          <ProviderIcon />
          마이페이지
        </Link>
        <button
          type="button"
          onClick={handleSignOut}
          className={`px-3 py-1.5 text-sm transition-colors ${themeClass('text-black/70 font-medium hover:underline underline-offset-4', 'text-gray-400 dark:text-slate-500 hover:text-gray-600 dark:hover:text-slate-300')}`}
        >
          로그아웃
        </button>
      </>
    );
  }

  return (
    <Link
      href={loginUrl}
      className={`text-sm py-2 px-4 ${themeClass('btn-nb btn-nb-primary', 'btn btn-primary')}`}
    >
      로그인
    </Link>
  );
}
