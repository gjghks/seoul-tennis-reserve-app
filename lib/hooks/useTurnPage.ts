import { useCallback, useLayoutEffect, useRef } from 'react';

interface TurnPageOptions {
  offset: number;
  setOffset: (offset: number) => void;
  isLoading: boolean;
}

/**
 * 쪽을 넘기면 목록의 처음을 보여준다. 불러오는 동안 짧아진 화면이 새 쪽과 함께 길어지면
 * 브라우저가 이전 위치(목록 끝)로 되돌리므로, 새 쪽이 온 뒤에도 한 번 더 맞춘다.
 */
export function useTurnPage({ offset, setOffset, isLoading }: TurnPageOptions) {
  const listRef = useRef<HTMLDivElement>(null);
  const turning = useRef(false);

  useLayoutEffect(() => {
    if (!turning.current) return;
    turning.current = isLoading;
    listRef.current?.scrollIntoView({ block: 'start', behavior: 'instant' });
  }, [offset, isLoading]);

  const turnPage = useCallback((next: number) => {
    turning.current = true;
    setOffset(next);
  }, [setOffset]);

  return { listRef, turnPage };
}
