import { useMemo, useState } from 'react';
import { useTennisData } from '@/contexts/TennisDataContext';
import type { SeoulService } from '@/lib/seoulApi';
import { computeAllDistrictStats, type AllDistrictStats } from '@/lib/utils/districtStats';

/**
 * 서버에 저장된 페이지(revalidate)의 자료보다 앱이 받아 둔 목록이 더 새것일 때만 그 목록을 준다.
 * 앱의 목록도 캐시를 거쳐 오므로 더 오래됐을 수 있어 반드시 받은 시각을 비교한다.
 * 한 번 바꾼 뒤에는 더 오래되거나 일부가 빠진 응답이 와도 되돌아가지 않는다.
 */
function useNewerCourts(savedAt: string) {
  const { data, mutate } = useTennisData();
  const [accepted, setAccepted] = useState<{ courts: SeoulService[]; updatedAt: string } | null>(null);
  const refresh = async () => { await mutate(); };

  let newer = accepted && isNewer(accepted.updatedAt, savedAt) ? accepted : null;
  if (data?.lastUpdated && !data.partial && isNewer(data.lastUpdated, newer?.updatedAt ?? savedAt)) {
    newer = { courts: data.courts, updatedAt: data.lastUpdated };
    setAccepted(newer);
  }
  return { newer, refresh };
}

function isNewer(a: string, b: string): boolean {
  return Date.parse(a) > Date.parse(b);
}

export function useFreshCourts(savedCourts: SeoulService[], savedAt: string) {
  const { newer, refresh } = useNewerCourts(savedAt);
  return { ...(newer ?? { courts: savedCourts, updatedAt: savedAt }), refresh };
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
