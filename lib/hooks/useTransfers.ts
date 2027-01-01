import useSWR from 'swr';
import type { CourtTransfer, TransferStatus } from '@/lib/constants/transfers';

const fetcher = async (url: string) => {
  const res = await fetch(url);
  if (!res.ok) throw new Error('양도글을 불러오지 못했습니다. 잠시 후 다시 시도해주세요.');
  return res.json();
};

interface UseTransfersOptions {
  limit?: number;
  offset?: number;
  district?: string;
  status?: TransferStatus;
  my?: boolean;
}

export function useTransfers(options: UseTransfersOptions = {}) {
  const { limit = 20, offset = 0, district, status = 'available', my } = options;

  const params = new URLSearchParams({
    limit: String(limit),
    offset: String(offset),
    status,
  });
  if (my) params.set('my', 'true');
  if (district) params.set('district', district);

  const { data, error, isValidating, mutate } = useSWR<{ transfers: CourtTransfer[]; total: number }>(
    `/api/transfers?${params.toString()}`,
    fetcher,
    { revalidateOnFocus: false, dedupingInterval: 30_000 }
  );

  return {
    transfers: data?.transfers ?? [],
    total: data?.total ?? 0,
    // 캐시를 비운 목록은 SWR이 isLoading=false로 알려 주므로 데이터 유무로 판단한다.
    // 실패한 뒤 다시 받는 동안에는 오류 안내를 그대로 두도록 불러오는 중으로 보지 않는다.
    isLoading: !data && !error,
    isValidating,
    error,
    mutate,
  };
}
