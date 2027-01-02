import { Suspense, useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';

function FollowAddress({ onChange }: { onChange: (mine: boolean) => void }) {
  const mine = useSearchParams().get('my') === '1';
  useEffect(() => onChange(mine), [mine, onChange]);
  return null;
}

/**
 * 목록에서 내 글만 볼지. 주소(?my=1)와 늘 같게 유지해, 메뉴로 다시 열거나 뒤로 와도 주소대로 보인다.
 * 세 번째 값은 화면 안에 그려야 한다. useSearchParams가 미리 만든 HTML에서 목록을 빼지 않도록 따로 감쌌다.
 * onSwitch는 바뀌지 않는 함수여야 한다.
 */
export function useMyMode(onSwitch: () => void) {
  const { user } = useAuth();
  const [mine, setMine] = useState(false);
  const follow = useCallback((next: boolean) => { setMine(next); onSwitch(); }, [onSwitch]);
  const choose = useCallback((next: boolean) => {
    const url = new URL(window.location.href);
    if (next) url.searchParams.set('my', '1');
    else url.searchParams.delete('my');
    window.history.replaceState(null, '', url);
    follow(next);
  }, [follow]);
  return [!!user && mine, choose, <Suspense key="my" fallback={null}><FollowAddress onChange={follow} /></Suspense>] as const;
}
