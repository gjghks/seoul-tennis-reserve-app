import { useCallback, useEffectEvent, useLayoutEffect, useState } from 'react';

/**
 * 화면에서 고른 값을 주소(?key=값)에 남겨, 다른 화면에 갔다가 뒤로 와도 그대로 보여준다. 고르지 않았으면 null.
 * 미리 만든 HTML은 주소를 모르므로 붙은 뒤, 그리기 전에 읽는다. 그래야 브라우저가 되돌린 스크롤 위치가 맞는다.
 * 주소는 누구나 고칠 수 있으니 쓰는 쪽에서 아는 값인지 확인한다.
 */
export function useAddressState(key: string, onRestore?: (value: string) => void) {
  const [value, setValue] = useState<string | null>(null);

  const restore = useEffectEvent((saved: string) => {
    setValue(saved);
    onRestore?.(saved);
  });
  useLayoutEffect(() => {
    const saved = new URLSearchParams(window.location.search).get(key);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (saved !== null) restore(saved);
  }, [key]);

  const choose = useCallback((next: string | null) => {
    setValue(next);
    const url = new URL(window.location.href);
    if (next === null) url.searchParams.delete(key);
    else url.searchParams.set(key, next);
    window.history.replaceState(null, '', url);
  }, [key]);

  return [value, choose] as const;
}
