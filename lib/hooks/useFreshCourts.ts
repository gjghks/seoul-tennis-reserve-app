import { useTennisData } from '@/contexts/TennisDataContext';
import type { SeoulService } from '@/lib/seoulApi';

/**
 * 서버에 저장된 페이지(revalidate)의 목록을, 앱이 받아 둔 목록이 더 새것일 때만 바꿔 준다.
 * 앱의 목록도 캐시를 거쳐 오므로 더 오래됐을 수 있어 반드시 받은 시각을 비교한다.
 */
export function useFreshCourts(savedCourts: SeoulService[], savedAt: string) {
  const { data, mutate } = useTennisData();
  const refresh = async () => { await mutate(); };

  if (data?.lastUpdated && !data.partial && Date.parse(data.lastUpdated) > Date.parse(savedAt)) {
    return { courts: data.courts, updatedAt: data.lastUpdated, refresh };
  }
  return { courts: savedCourts, updatedAt: savedAt, refresh };
}
