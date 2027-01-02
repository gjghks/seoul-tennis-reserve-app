import { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';

/** 목록에서 내 글만 볼지. 마이페이지가 여는 주소(?my=1)로 들어오면 켠 채로 시작한다. */
export function useMyMode() {
  const { user } = useAuth();
  const [mine, setMine] = useState(false);
  // useSearchParams를 쓰면 미리 만든 HTML에서 목록 화면이 통째로 빠지므로 주소를 직접 읽는다.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('my') === '1') setMine(true);
  }, []);
  return [!!user && mine, setMine] as const;
}
