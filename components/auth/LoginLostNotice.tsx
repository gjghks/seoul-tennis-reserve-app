'use client';

import { useAuth } from '@/contexts/AuthContext';
import { useThemeClass } from '@/lib/cn';

/** 글을 쓰는 중에 로그인이 풀렸을 때. 이 탭에서 로그인하러 가면 쓰던 글이 사라지므로 새 탭을 연다. */
export default function LoginLostNotice() {
  const { user } = useAuth();
  const themeClass = useThemeClass();
  if (user) return null;
  return (
    <div
      role="alert"
      className={themeClass(
        'mb-6 p-4 text-sm font-bold bg-[#facc15] text-black border-2 border-black rounded-[5px]',
        'mb-6 p-4 text-sm bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 border border-amber-200 dark:border-amber-900 rounded-xl'
      )}
    >
      로그인이 풀렸습니다. 쓰던 내용은 그대로 있으니 이 화면을 닫지 말고,{' '}
      <a href="/login" target="_blank" rel="noopener" className="underline font-bold">새 탭에서 로그인</a>한 뒤 돌아와 저장해주세요.
    </div>
  );
}
