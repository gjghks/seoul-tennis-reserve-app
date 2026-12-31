import { useMemo, useState } from 'react';
import { useTennisData } from '@/contexts/TennisDataContext';
import type { SeoulService } from '@/lib/seoulApi';
import { computeAllDistrictStats, type AllDistrictStats } from '@/lib/utils/districtStats';

/**
 * 서버에 저장된 페이지(revalidate)의 자료보다 앱이 받아 둔 목록이 오래되지 않았을 때만 그 목록을 준다.
 * 앱의 목록도 캐시를 거쳐 오므로 더 오래됐을 수 있어 반드시 받은 시각을 비교한다.
 * 시각이 같아도 나중에 온 응답을 쓴다. 서울시 목록이 같아도 외부 시설 상태는 바뀌었을 수 있다(자정 등).
 * 한 번 바꾼 뒤에는 더 오래되거나 일부가 빠진 응답이 와도 되돌아가지 않는다.
 */
function useNewerCourts(savedAt: string) {
  const { data, mutate } = useTennisData();
  const [accepted, setAccepted] = useState<{ source: unknown; courts: SeoulService[]; updatedAt: string } | null>(null);
  const refresh = async () => { await mutate(); };

  let newer = accepted && isNotOlder(accepted.updatedAt, savedAt) ? accepted : null;
  if (data?.lastUpdated && !data.partial && data !== accepted?.source && isNotOlder(data.lastUpdated, newer?.updatedAt ?? savedAt)) {
    newer = { source: data, courts: data.courts, updatedAt: data.lastUpdated };
    setAccepted(newer);
  }
  return { newer, refresh };
}

function isNotOlder(a: string, b: string): boolean {
  return Date.parse(a) >= Date.parse(b);
}

export function useFreshCourts(savedCourts: SeoulService[], savedAt: string) {
  const { newer, refresh } = useNewerCourts(savedAt);
  return { courts: newer?.courts ?? savedCourts, updatedAt: newer?.updatedAt ?? savedAt, refresh };
}

/** 구별 통계판. 숫자와 서울 평균, 받은 시각(lastUpdated)이 항상 같은 목록에서 나온다. */
export function useFreshDistrictStats(saved: AllDistrictStats) {
  const { newer, refresh } = useNewerCourts(saved.lastUpdated);
  const stats = useMemo(
    () => (newer ? computeAllDistrictStats(newer.courts, newer.updatedAt) : saved),
    [newer, saved]
  );
  return { stats, refresh };
}
