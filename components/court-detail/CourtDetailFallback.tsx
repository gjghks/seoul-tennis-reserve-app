'use client';

import Link from 'next/link';
import useSWR from 'swr';
import type { SeoulService } from '@/lib/seoulApi';
import { useTennisData } from '@/contexts/TennisDataContext';
import { District } from '@/lib/constants/districts';
import { useThemeClass } from '@/lib/cn';
import { pickSimilarCourts } from '@/lib/utils/similarCourts';
import CourtDetailClient from './CourtDetailClient';

interface CourtDetailFallbackProps {
  districtSlug: string;
  courtId: string;
  district: District;
}

async function fetchJson(url: string) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to load ${url}: ${res.status}`);
  return res.json();
}

export default function CourtDetailFallback({ districtSlug, courtId, district }: CourtDetailFallbackProps) {
  const themeClass = useThemeClass();
  const { courts, isLoading, error, lastUpdated, mutate } = useTennisData();

  const listCourt = courts.find(c => c.SVCID === courtId);
  // List data omits the detail text (DTLCONT); fetch the full record for this one court in
  // parallel with the list. Prefer it; use the list record only if that request failed, so the
  // page never flashes without its detail section.
  const { data: detail, error: detailError, isLoading: detailLoading } = useSWR<{ court?: SeoulService; lastUpdated?: string }>(
    `/api/tennis?svcId=${encodeURIComponent(courtId)}`,
    fetchJson,
  );
  const court = detail?.court ?? (detailError ? listCourt : undefined);

  if (court) {
    return (
      <CourtDetailClient
        court={court}
        savedAt={(detail?.court ? detail.lastUpdated : lastUpdated) ?? ''}
        district={district}
        districtSlug={districtSlug}
        similarCourts={pickSimilarCourts(court, courts)}
      />
    );
  }

  if (isLoading || (detailLoading && listCourt)) {
    return (
      <div className="container py-12 text-center">
        <div className="animate-spin h-8 w-8 border-4 border-green-500 border-t-transparent rounded-full mx-auto mb-4" />
        <p className={themeClass('text-black dark:text-slate-100 font-bold', 'text-gray-600 dark:text-slate-400')}>
          테니스장 정보를 불러오는 중...
        </p>
      </div>
    );
  }

  if (error || courts.length === 0) {
    return (
      <div className="container py-12">
        <div className={`max-w-md mx-auto text-center ${themeClass('card-nb p-8 bg-white dark:bg-slate-900', 'card p-8')}`}>
          <p className={`mb-4 ${themeClass('text-red-600 dark:text-red-400 font-bold', 'text-red-500 dark:text-red-400')}`}>
            데이터를 불러오는데 실패했습니다.
          </p>
          <button
            type="button"
            onClick={() => mutate()}
            className={themeClass('btn-nb btn-nb-yellow', 'btn btn-secondary')}
          >
            다시 시도
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="container py-12">
      <div className={`max-w-md mx-auto text-center ${themeClass('card-nb p-8 bg-white dark:bg-slate-900', 'card p-8')}`}>
        <p className={`mb-4 ${themeClass('text-black dark:text-slate-100 font-bold', 'text-gray-700 dark:text-slate-200')}`}>
          해당 테니스장을 찾을 수 없습니다.
        </p>
        <Link
          href={`/${districtSlug}`}
          className={themeClass('btn-nb btn-nb-yellow', 'btn btn-secondary')}
        >
          {district.nameKo} 목록으로 돌아가기
        </Link>
      </div>
    </div>
  );
}
