'use client';

import { useRouter, useParams } from 'next/navigation';
import { useThemeClass } from '@/lib/cn';
import { useToast } from '@/contexts/ToastContext';
import { useRefreshLists } from '@/lib/hooks/useRefreshLists';
import RecordDetail from '@/components/records/RecordDetail';
import useSWR from 'swr';
import { fetchJson, isNotFound } from '@/lib/fetchJson';
import type { GameRecord } from '@/lib/constants/tennis';
import DetailLoadError from '@/components/ui/DetailLoadError';
import LoadError from '@/components/ui/LoadError';
import Spinner from '@/components/ui/Spinner';

export default function RecordDetailPage() {
  const router = useRouter();
  const params = useParams();
  const id = params?.id as string;
  const themeClass = useThemeClass();
  const { showToast } = useToast();
  const refreshLists = useRefreshLists();

  const { data, error, isValidating, mutate } = useSWR<{ record: GameRecord }>(
    id ? `/api/records/${id}` : null, 
    fetchJson
  );

  const handleDelete = async () => {
    if (!window.confirm('정말 삭제하시겠습니까?')) return;

    try {
      const res = await fetch(`/api/records/${id}`, {
        method: 'DELETE',
      });

      if (!res.ok) throw new Error('Failed to delete');

      void refreshLists('records');
      showToast('기록이 삭제되었습니다', 'success');
      router.push('/records');
    } catch {
      showToast('삭제 중 오류가 발생했습니다', 'error');
    }
  };

  if (!data && !error) {
    return (
      <div className={`flex items-center justify-center min-h-screen ${themeClass('bg-nb-bg', '')}`}>
        <Spinner />
      </div>
    );
  }

  if (!data?.record || isNotFound(error)) {
    return (
      <div className={`min-h-screen ${themeClass('bg-nb-bg', '')}`}>
        <DetailLoadError what="기록을" error={error} isRetrying={isValidating} onRetry={() => { void mutate(); }} listHref="/records" />
      </div>
    );
  }

  return (
    <div className={`min-h-screen pb-20 ${themeClass('bg-nb-bg', '')}`}>
      <div className="container mx-auto px-4 py-8 max-w-2xl">
        {error && <LoadError compact message="새로고침하지 못했습니다. 아래는 전에 받은 내용입니다." isRetrying={isValidating} onRetry={() => { void mutate(); }} />}
        <RecordDetail 
          record={data.record} 
          onEdit={() => router.push(`/records/${id}/edit`)} 
          onDelete={handleDelete} 
        />
      </div>
    </div>
  );
}
