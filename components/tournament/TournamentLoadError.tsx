'use client';

import Link from 'next/link';
import LoadError, { useLoadErrorButtonClass } from '@/components/ui/LoadError';
import { RequestError } from '@/lib/tournament/request';
import { loginUrl } from '@/lib/utils/loginUrl';

interface TournamentLoadErrorProps {
  error: Error;
  /** 로그인한 뒤 돌아올 주소 */
  path: string;
  isRetrying: boolean;
  onRetry: () => void;
}

/** 주최자가 자기 대회를 열지 못했을 때의 안내. */
export default function TournamentLoadError({ error, path, isRetrying, onRetry }: TournamentLoadErrorProps) {
  const buttonClass = useLoadErrorButtonClass();
  const status = error instanceof RequestError ? error.status : 0;
  const loggedOut = status === 401;
  const notMine = status === 403 || status === 404;
  return (
    <LoadError
      message={notMine ? `${error.message} 참가자라면 주최자에게 공유 링크를 받아주세요.` : error.message}
      isRetrying={isRetrying}
      onRetry={loggedOut || notMine ? undefined : onRetry}
    >
      {loggedOut && <Link href={loginUrl(path)} className={buttonClass}>로그인하기</Link>}
      <Link href="/tournaments" className={buttonClass}>목록으로 돌아가기</Link>
    </LoadError>
  );
}
