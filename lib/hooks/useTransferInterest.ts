import useSWR from 'swr';
import { fetchJson } from '@/lib/fetchJson';
import { sendJson } from '@/lib/utils/sendJson';
import type { TransferInterest } from '@/lib/constants/transfers';

interface UseTransferInterestOptions {
  transferId: string;
  enabled?: boolean;
}

export function useTransferInterest({ transferId, enabled = true }: UseTransferInterestOptions) {
  const { data, error, isLoading, isValidating, mutate } = useSWR<{
    myInterest: TransferInterest | null;
    interests: TransferInterest[];
    isSeller: boolean;
  }>(
    enabled && transferId ? `/api/transfers/${transferId}/interest` : null,
    fetchJson
  );

  const send = async (method: string, body: unknown, fallback: string) => {
    await sendJson(`/api/transfers/${transferId}/interest`, method, body, fallback);
    await mutate();
  };

  const expressInterest = (message?: string) => send('POST', { message }, '관심 표시에 실패했습니다.');

  const withdrawInterest = () => send('DELETE', undefined, '관심 철회에 실패했습니다.');

  const updateInterestStatus = (interestId: string, status: 'accepted' | 'rejected') =>
    send('PATCH', { interest_id: interestId, status }, '상태 변경에 실패했습니다.');

  return {
    myInterest: data?.myInterest ?? null,
    interests: data?.interests ?? [],
    isSeller: data?.isSeller ?? false,
    hasData: !!data,
    isLoading,
    isValidating,
    error,
    mutate,
    expressInterest,
    withdrawInterest,
    updateInterestStatus,
  };
}
