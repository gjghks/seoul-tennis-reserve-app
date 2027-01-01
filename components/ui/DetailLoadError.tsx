'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import LoadError, { useLoadErrorButtonClass } from '@/components/ui/LoadError';
import { HttpError, isNotFound } from '@/lib/fetchJson';
import { loginUrl } from '@/lib/utils/loginUrl';

interface DetailLoadErrorProps {
  /** 조사까지 붙인 이름. 예: '모집글을' */
  what: string;
  error: unknown;
  isRetrying: boolean;
  onRetry: () => void;
  listHref: string;
}

/** 글 하나를 보여줄 수 없을 때의 안내. 정말 없을 때만 없다고 한다. */
export default function DetailLoadError({ what, error, isRetrying, onRetry, listHref }: DetailLoadErrorProps) {
  const pathname = usePathname();
  const buttonClass = useLoadErrorButtonClass();
  const missing = isNotFound(error);
  const loggedOut = error instanceof HttpError && error.status === 401;
  return (
    // .container의 여백과 너비가 Tailwind보다 우선하므로 같은 요소에 쓰지 않는다.
    <div className="px-4 py-12">
      <div className="max-w-2xl mx-auto">
        <LoadError
          message={missing ? `${what} 찾을 수 없습니다.` : loggedOut ? '로그인이 필요합니다.' : `${what} 불러오지 못했습니다. 잠시 후 다시 시도해주세요.`}
          isRetrying={isRetrying}
          onRetry={missing || loggedOut ? undefined : onRetry}
        >
          {loggedOut && <Link href={loginUrl(pathname)} className={buttonClass}>로그인하기</Link>}
          <Link href={listHref} className={buttonClass}>목록으로 돌아가기</Link>
        </LoadError>
      </div>
    </div>
  );
}
