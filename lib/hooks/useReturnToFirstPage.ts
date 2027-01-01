import { useLayoutEffect, useRef } from 'react';
import type { KeyedMutator } from 'swr';

interface ReturnToFirstPageOptions<T> {
  offset: number;
  setOffset: (offset: number) => void;
  /** 지금 쪽을 새로 받았는데 비어 있는지 */
  isEmpty: boolean;
  mutate: KeyedMutator<T>;
}

/** 글이 줄어 지금 쪽이 없어지면 첫 쪽으로 돌아가고, 쪽수가 맞도록 첫 쪽을 다시 받는다. */
export function useReturnToFirstPage<T>({ offset, setOffset, isEmpty, mutate }: ReturnToFirstPageOptions<T>) {
  const returning = useRef(false);
  const isGone = isEmpty && offset > 0;

  useLayoutEffect(() => {
    if (isGone) {
      returning.current = true;
      // 빈 쪽을 기억해 두면 글이 다시 늘어도 그 쪽을 열 수 없다.
      void mutate(undefined, { revalidate: false });
      setOffset(0);
    } else if (offset === 0 && returning.current) {
      returning.current = false;
      void mutate();
    }
  }, [isGone, offset, setOffset, mutate]);
}
