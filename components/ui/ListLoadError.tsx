'use client';

import LoadError, { useLoadErrorButtonClass } from '@/components/ui/LoadError';

interface ListLoadErrorProps {
  /** 불러오던 것. 예: '매칭 글' */
  what: string;
  /** 전에 받은 목록이 화면에 남아 있는지 */
  hasList: boolean;
  isRetrying: boolean;
  onRetry: () => void;
  /** 첫 쪽이 아닐 때 첫 쪽으로 돌아가기 */
  onFirstPage?: () => void;
}

/** 목록을 받지 못했을 때의 안내. 전에 받은 목록이 있으면 그 위에 작게 보여준다. */
export default function ListLoadError({ what, hasList, isRetrying, onRetry, onFirstPage }: ListLoadErrorProps) {
  const buttonClass = useLoadErrorButtonClass();
  return (
    <LoadError
      message={hasList
        ? '새로고침하지 못했습니다. 아래는 전에 받은 목록입니다.'
        : `${what} 목록을 불러오지 못했습니다. 잠시 후 다시 시도해주세요.`}
      compact={hasList}
      isRetrying={isRetrying}
      onRetry={onRetry}
    >
      {!hasList && onFirstPage && (
        <button type="button" onClick={onFirstPage} className={buttonClass}>첫 페이지로</button>
      )}
    </LoadError>
  );
}
