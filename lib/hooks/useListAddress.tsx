import { Suspense, useCallback, useLayoutEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';

function FollowAddress({ onChange }: { onChange: (search: string) => void }) {
  const search = useSearchParams().toString();
  // 기억해 둔 목록이 있으면 처음 상태를 거치지 않고 바로 그리도록 화면에 나오기 전에 맞춘다.
  useLayoutEffect(() => onChange(search), [search, onChange]);
  return null;
}

/**
 * 목록에서 고른 조건과 쪽. 주소(?status=closed&page=2)에 남겨, 글을 보고 뒤로 와도 그대로 보인다.
 * choices는 조건마다 고를 수 있는 값이고 첫 값이 처음 상태다. 바뀌지 않는 값이어야 한다.
 * followAddress는 화면 안에 그려야 한다(useMyMode와 같은 이유).
 */
export function useListAddress<K extends string>(choices: Record<K, readonly string[]>, pageSize: number) {
  const [search, setSearch] = useState('');

  const change = useCallback((name: string, value: string | null) => {
    const url = new URL(window.location.href);
    url.searchParams.delete('page');
    if (value) url.searchParams.set(name, value);
    else url.searchParams.delete(name);
    window.history.replaceState(null, '', url);
    setSearch(url.searchParams.toString());
  }, []);
  /** 조건을 바꾸면 첫 쪽부터 보여준다. */
  const setFilter = useCallback((name: K, value: string) => change(name, value === choices[name][0] ? null : value), [change, choices]);
  const setOffset = useCallback((offset: number) => change('page', offset > 0 ? String(offset / pageSize + 1) : null), [change, pageSize]);

  const { filters, offset } = useMemo(() => {
    const params = new URLSearchParams(search);
    const names = Object.keys(choices) as K[];
    const page = params.get('page') ?? '';
    return {
      filters: Object.fromEntries(names.map((name) => {
        const value = params.get(name);
        return [name, value !== null && choices[name].includes(value) ? value : choices[name][0]];
      })) as Record<K, string>,
      offset: /^[1-9]\d{0,3}$/.test(page) ? (Number(page) - 1) * pageSize : 0,
    };
  }, [search, choices, pageSize]);

  return { filters, offset, setFilter, setOffset, followAddress: <Suspense key="list" fallback={null}><FollowAddress onChange={setSearch} /></Suspense> };
}
