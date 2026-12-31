import { useSyncExternalStore } from 'react';

/**
 * localStorage에 저장하는 화면 설정(테마, 보기 방식).
 *
 * 서버 HTML은 늘 기본값으로 만들어진다. 첫 렌더부터 저장된 값을 쓰면 React가 서버가 만든 class를
 * 고치지 않아 두 모양이 섞인다. 서버와 같은 기본값으로 hydrate한 뒤 저장된 값으로 바꾼다.
 */
export function createStoredChoice<T extends string>(key: string, values: readonly T[], fallback: T) {
  // 저장소를 못 쓰는 브라우저에서도 화면을 떠날 때까지는 고른 값을 유지한다.
  let current: T | null = null;
  const listeners = new Set<() => void>();

  const get = (): T => {
    if (current) return current;
    try {
      const stored = localStorage.getItem(key);
      return values.find((value) => value === stored) ?? fallback;
    } catch {
      return fallback;
    }
  };

  const set = (value: T): void => {
    current = value;
    try {
      localStorage.setItem(key, value);
    } catch { /* 저장소 차단 */ }
    listeners.forEach((listener) => listener());
  };

  // 다른 탭에서 바꾼 값을 따라간다. key가 null이면 저장소 전체를 비운 것이다.
  const onStorage = (event: StorageEvent) => {
    if (event.key !== key && event.key !== null) return;
    current = null;
    listeners.forEach((listener) => listener());
  };

  const subscribe = (listener: () => void) => {
    if (listeners.size === 0) window.addEventListener('storage', onStorage);
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
      if (listeners.size > 0) return;
      window.removeEventListener('storage', onStorage);
      current = null;
    };
  };

  return { get, set, useValue: () => useSyncExternalStore(subscribe, get, () => fallback) };
}
