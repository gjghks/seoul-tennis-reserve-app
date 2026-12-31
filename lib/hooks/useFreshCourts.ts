import { useState } from 'react';
import { useTennisData } from '@/contexts/TennisDataContext';
import type { SeoulService } from '@/lib/seoulApi';

/**
 * 서버에 저장된 페이지(revalidate)의 목록을, 앱이 받아 둔 목록이 더 새것일 때만 바꿔 준다.
 * 앱의 목록도 캐시를 거쳐 오므로 더 오래됐을 수 있어 반드시 받은 시각을 비교한다.
 * 한 번 바꾼 뒤에는 더 오래되거나 일부가 빠진 응답이 와도 되돌아가지 않는다.
 */
export function useFreshCourts(savedCourts: SeoulService[], savedAt: string) {
  const { data, mutate } = useTennisData();
  const [accepted, setAccepted] = useState<{ courts: SeoulService[]; updatedAt: string } | null>(null);
  const refresh = async () => { await mutate(); };

  let newest = { courts: savedCourts, updatedAt: savedAt };
  if (accepted && isNewer(accepted.updatedAt, newest.updatedAt)) newest = accepted;
  if (data?.lastUpdated && !data.partial && isNewer(data.lastUpdated, newest.updatedAt)) {
    newest = { courts: data.courts, updatedAt: data.lastUpdated };
    setAccepted(newest);
  }
  return { ...newest, refresh };
}

function isNewer(a: string, b: string): boolean {
  return Date.parse(a) > Date.parse(b);
}
