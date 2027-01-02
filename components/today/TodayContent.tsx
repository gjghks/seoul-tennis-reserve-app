'use client';

import Link from 'next/link';
import PullToRefresh from 'react-simple-pull-to-refresh';
import { useThemeClass } from '@/lib/cn';
import { KOREAN_TO_SLUG, SLUG_TO_KOREAN } from '@/lib/constants/districts';
import type { SeoulService } from '@/lib/seoulApi';
import Spinner from '@/components/ui/Spinner';
import { useMemo, useState } from 'react';
import { isIndependentCourt } from '@/lib/data/independentCourts';
import { useAddressState } from '@/lib/hooks/useAddressState';
import { useFreshCourts } from '@/lib/hooks/useFreshCourts';
import { TEMPORARY_CLOSURE_STATUS } from '@/lib/data/independentCourts';
import { getStatusLabel, hasTodayOnlyStatus, isCourtAvailable } from '@/lib/utils/courtStatus';
import { getKSTComponents, toDateTimeLocalValue } from '@/lib/date';

interface TodayContentProps {
  /** 예약할 수 있거나 외부에서 예약하는 코트 */
  courts: SeoulService[];
  updatedAt: string;
}

function groupByDistrict(courts: SeoulService[]): Record<string, SeoulService[]> {
  const groups: Record<string, SeoulService[]> = {};
  for (const court of courts) (groups[court.AREANM] ??= []).push(court);
  return groups;
}

export default function TodayContent({ courts: savedCourts, updatedAt: savedAt }: TodayContentProps) {
  const themeClass = useThemeClass();
  const { courts: allCourts, updatedAt, refresh } = useFreshCourts(savedCourts, savedAt);

  const { courts, externalCourts, totalAvailable, totalExternal } = useMemo(() => {
    const available = allCourts.filter((court) => isCourtAvailable(court.SVCSTATNM));
    // 오늘 가능한 외부 시설은 위 목록에 이미 있다.
    const external = allCourts.filter((court) => isIndependentCourt(court.SVCID) && !isCourtAvailable(court.SVCSTATNM));
    return {
      courts: groupByDistrict(available),
      externalCourts: groupByDistrict(external),
      totalAvailable: available.length,
      totalExternal: external.length,
    };
  }, [allCourts]);
  const totalDistricts = Object.keys(courts).length;

  const [firstDistricts] = useState(() => Object.keys(courts).slice(0, 3));
  const [openSlugs, setOpenSlugs] = useAddressState('open');
  const expandedDistricts = new Set(
    openSlugs === null ? firstDistricts : openSlugs.split('.').map((slug) => SLUG_TO_KOREAN[slug])
  );

  const toggleDistrict = (district: string) => {
    const newExpanded = new Set(expandedDistricts);
    if (newExpanded.has(district)) {
      newExpanded.delete(district);
    } else {
      newExpanded.add(district);
    }
    setOpenSlugs([...newExpanded].map((name) => KOREAN_TO_SLUG[name]).filter(Boolean).join('.'));
  };

  // 방문 시각이 아니라 데이터를 받은 시각이다. 이 페이지는 저장되므로 날짜도 지금과 다를 수 있다.
  const updated = getKSTComponents(updatedAt);
  const dateStr = `${updated.year}년 ${updated.month}월 ${updated.day}일`;
  const timeStr = toDateTimeLocalValue(updatedAt).slice(11);

  const sortedDistricts = Object.keys(courts).sort();
  const sortedExternalDistricts = Object.keys(externalCourts).sort();

  return (
    <PullToRefresh
      onRefresh={refresh}
      pullingContent={
        <div className={`flex items-center justify-center py-4 ${themeClass('text-black dark:text-slate-100 font-bold', 'text-green-700 dark:text-green-400')}`}>
          <span>↓ 당겨서 새로고침</span>
        </div>
      }
      refreshingContent={
        <div className={`flex items-center justify-center py-4 ${themeClass('text-black dark:text-slate-100 font-bold', 'text-green-700 dark:text-green-400')}`}>
          <Spinner size="md" className="mr-2" />
          <span>새로고침 중...</span>
        </div>
      }
    >
    <div className={`min-h-screen scrollbar-hide ${themeClass('bg-nb-bg', 'bg-gray-50 dark:bg-slate-900')}`}>
      <section className={themeClass('court-pattern-nb text-white py-6', 'court-pattern text-white py-6')}>
        <div className="container relative z-10">
          <nav className="mb-3">
            <ol className="flex items-center gap-1.5 text-sm text-white/85">
              <li>
                <Link href="/" className="hover:text-white transition-colors">
                  홈
                </Link>
              </li>
              <li>/</li>
              <li className="text-white font-bold">오늘 예약 가능</li>
            </ol>
          </nav>
          <h1
            className={themeClass(
              'text-2xl sm:text-3xl font-black uppercase tracking-tight',
              'text-2xl sm:text-3xl font-bold'
            )}
          >
            오늘 예약 가능한 테니스장
          </h1>
          <p className={`mt-2 text-sm ${themeClass('text-white/85 font-medium', 'text-white/85')}`}>
            지금 바로 예약할 수 있는 코트를 확인하세요.
          </p>

          <div className={`mt-4 flex flex-wrap gap-3 ${themeClass('', '')}`}>
            <div
              className={`px-4 py-2 rounded-lg ${themeClass(
                'bg-black/20 border-2 border-white/30',
                'bg-white/10 backdrop-blur-sm'
              )}`}
            >
              <div className={`text-2xl font-bold ${themeClass('text-[#facc15]', 'text-white')}`}>
                {totalAvailable}건
              </div>
              <div className="text-xs text-white/85">예약 가능</div>
            </div>
            <div
              className={`px-4 py-2 rounded-lg ${themeClass(
                'bg-black/20 border-2 border-white/30',
                'bg-white/10 backdrop-blur-sm'
              )}`}
            >
              <div className={`text-2xl font-bold ${themeClass('text-[#93c5fd]', 'text-white')}`}>
                {totalExternal}
              </div>
              <div className="text-xs text-white/85">외부 예약</div>
            </div>
            <div
              className={`px-4 py-2 rounded-lg ${themeClass(
                'bg-black/20 border-2 border-white/30',
                'bg-white/10 backdrop-blur-sm'
              )}`}
            >
              <div className={`text-2xl font-bold ${themeClass('text-[#facc15]', 'text-white')}`}>
                {totalDistricts}
              </div>
              <div className="text-xs text-white/85">예약 가능 지역</div>
            </div>
            <div
              className={`px-4 py-2 rounded-lg ${themeClass(
                'bg-black/20 border-2 border-white/30',
                'bg-white/10 backdrop-blur-sm'
              )}`}
            >
              <div className={`text-sm font-bold ${themeClass('text-white', 'text-white')}`}>
                {dateStr}
              </div>
              <div className="text-xs text-white/85">{timeStr} 기준</div>
            </div>
          </div>
        </div>
      </section>

      <section className="container py-6">
        {totalAvailable === 0 ? (
          <div
            className={`p-8 text-center rounded-xl ${themeClass(
              'bg-white dark:bg-slate-800 border-[3px] border-black dark:border-[#f1f3f8] rounded-[10px] shadow-[4px_4px_0px_0px_#000] dark:shadow-[4px_4px_0px_0px_#f1f3f8]',
              'bg-white dark:bg-slate-800 border border-gray-100 dark:border-slate-800'
            )}`}
          >
            <svg className={themeClass('w-20 h-20 mx-auto mb-3', 'w-16 h-16 mx-auto mb-3')} viewBox="0 0 80 80" fill="none" aria-hidden="true">
              <rect x="20" y="16" width="40" height="48" rx="2" className={themeClass('stroke-black dark:stroke-slate-100 stroke-[2.5] fill-none', 'stroke-gray-300 stroke-[1.5] fill-none')} />
              <line x1="14" y1="40" x2="66" y2="40" className={themeClass('stroke-black dark:stroke-slate-100 stroke-[2.5]', 'stroke-gray-300 stroke-[1.5]')} style={{ animation: 'fav-pulse 2.5s ease-in-out infinite' }} strokeDasharray="4 4" />
              <path d="M35 35 L45 45 M45 35 L35 45" className={themeClass('stroke-black dark:stroke-slate-100 stroke-[2.5]', 'stroke-gray-400 stroke-[1.5]')} strokeLinecap="round" style={{ animation: 'fav-sparkle 3s ease-in-out infinite', animationDelay: '0.5s' }} />
              <circle cx="16" cy="12" r="2" className={themeClass('fill-black dark:fill-slate-100', 'fill-gray-400')} style={{ animation: 'fav-sparkle 2s ease-in-out infinite', animationDelay: '0s' }} />
              <circle cx="68" cy="64" r="1.5" className={themeClass('fill-black dark:fill-slate-100', 'fill-gray-400')} style={{ animation: 'fav-sparkle 2.5s ease-in-out infinite', animationDelay: '1s' }} />
            </svg>
            <h2 className={`text-lg font-bold mb-2 ${themeClass('text-black dark:text-slate-100', 'text-gray-900 dark:text-slate-100')}`}>
              현재 예약 가능한 코트가 없습니다
            </h2>
            <p className={`text-sm ${themeClass('text-black/60 dark:text-slate-400', 'text-gray-500 dark:text-slate-400')}`}>
              잠시 후 다시 확인해주세요.
            </p>
          </div>
        ) : (
          <>
            <h2
              className={`text-xl mb-4 ${themeClass(
                'font-black text-black dark:text-slate-100 uppercase tracking-tight',
                'font-bold text-gray-900 dark:text-slate-100'
              )}`}
            >
              지역별 예약 가능 코트
            </h2>

            <div className="space-y-3">
              {sortedDistricts.map((district) => {
                const districtCourts = courts[district];
                const isExpanded = expandedDistricts.has(district);
                const districtSlug = KOREAN_TO_SLUG[district];

                return (
                  <div
                    key={district}
                    className={`rounded-lg overflow-hidden ${themeClass(
                      'border-[3px] border-black dark:border-[#f1f3f8] shadow-[4px_4px_0px_0px_#000] dark:shadow-[4px_4px_0px_0px_#f1f3f8]',
                      'border border-gray-200 dark:border-slate-700'
                    )}`}
                  >
                    <button
                      type="button"
                      onClick={() => toggleDistrict(district)}
                      className={`w-full px-4 py-3 flex items-center justify-between font-bold transition-colors ${themeClass(
                        'bg-[#a3e635] text-black hover:bg-[#84cc16]',
                        'bg-gray-100 dark:bg-slate-800 text-gray-900 dark:text-slate-100 hover:bg-gray-200 dark:hover:bg-slate-700'
                      )}`}
                    >
                      <span className="flex items-center gap-2">
                        <span>{district}</span>
                        <span className={`text-sm ${themeClass('text-black/60', 'text-gray-500 dark:text-slate-400')}`}>
                          ({districtCourts.length})
                        </span>
                      </span>
                      <span className={`transition-transform ${isExpanded ? 'rotate-180' : ''}`}>
                        ▼
                      </span>
                    </button>

                    {isExpanded && (
                      <div className={`${themeClass('bg-white dark:bg-slate-800', 'bg-white dark:bg-slate-800')}`}>
                        <div className="divide-y divide-gray-200 dark:divide-slate-700">
                          {districtCourts.map((court) => (
                            <div
                              key={court.SVCID}
                              className={`p-4 ${themeClass('hover:bg-gray-50 dark:hover:bg-slate-700', 'hover:bg-gray-50 dark:hover:bg-slate-700')}`}
                            >
                              <div className="flex items-start justify-between gap-3 mb-2">
                                <div className="flex-1 min-w-0">
                                  <h3
                                    className={`font-bold text-sm mb-1 ${themeClass(
                                      'text-black dark:text-slate-100',
                                      'text-gray-900 dark:text-slate-100'
                                    )}`}
                                  >
                                    {court.SVCNM}
                                  </h3>
                                  <p
                                    className={`text-xs ${themeClass(
                                      'text-black/60 dark:text-slate-400',
                                      'text-gray-500 dark:text-slate-400'
                                    )}`}
                                  >
                                    {court.PLACENM}
                                  </p>
                                </div>
                                <Link
                                  href={`/${districtSlug}/${encodeURIComponent(court.SVCID)}`}
                                  className={`px-3 py-1.5 text-xs font-bold whitespace-nowrap transition-all ${themeClass(
                                    'bg-[#facc15] text-black border-2 border-black rounded-[5px] shadow-[2px_2px_0px_0px_#000] hover:translate-x-[2px] hover:translate-y-[2px] hover:shadow-none',
                                    'bg-green-100 text-green-700 rounded-lg hover:bg-green-200'
                                  )}`}
                                >
                                  예약
                                </Link>
                              </div>

                              <div className="grid grid-cols-2 gap-2 text-xs">
                                <div>
                                  <span className={`${themeClass('text-black/60 dark:text-slate-400', 'text-gray-500 dark:text-slate-400')}`}>
                                    이용료
                                  </span>
                                  <p className={`font-bold ${themeClass('text-black dark:text-slate-100', 'text-gray-900 dark:text-slate-100')}`}>
                                    {court.PAYATNM}
                                  </p>
                                </div>
                                <div>
                                  <span className={`${themeClass('text-black/60 dark:text-slate-400', 'text-gray-500 dark:text-slate-400')}`}>
                                    운영시간
                                  </span>
                                  <p className={`font-bold ${themeClass('text-black dark:text-slate-100', 'text-gray-900 dark:text-slate-100')}`}>
                                    {court.V_MIN || '-'} ~ {court.V_MAX || '-'}
                                  </p>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </>
        )}

        {sortedExternalDistricts.length > 0 && (
          <div className="mt-8">
            <h2
              className={`text-xl mb-2 ${themeClass(
                'font-black text-black dark:text-slate-100 uppercase tracking-tight',
                'font-bold text-gray-900 dark:text-slate-100'
              )}`}
            >
              외부에서 예약하는 테니스장
            </h2>
            <p className={`text-sm mb-4 ${themeClass('text-black/60 dark:text-slate-400 font-bold', 'text-gray-500 dark:text-slate-400')}`}>
              아래 시설은 각 관리공단에서 직접 예약합니다.
            </p>

            <div className="space-y-4">
              {sortedExternalDistricts.map((district) => {
                const districtCourts = externalCourts[district];
                return (
                  <div
                    key={`external-${district}`}
                    className={`rounded-lg overflow-hidden ${themeClass(
                      'border-[3px] border-black dark:border-[#f1f3f8] shadow-[4px_4px_0px_0px_#000] dark:shadow-[4px_4px_0px_0px_#f1f3f8] bg-white dark:bg-slate-800',
                      'border border-blue-200 dark:border-blue-900/40 bg-white dark:bg-slate-800'
                    )}`}
                  >
                    <div
                      className={`px-4 py-3 flex items-center justify-between ${themeClass(
                        'bg-[#93c5fd] border-b-2 border-black',
                        'bg-blue-100 dark:bg-blue-950/40 border-b border-blue-200 dark:border-blue-900/40'
                      )}`}
                    >
                      <span className={themeClass('font-black text-black uppercase tracking-tight', 'font-semibold text-blue-900 dark:text-blue-200')}>
                        {district}
                      </span>
                      <span className={`text-xs ${themeClass('font-bold text-black/70', 'font-medium text-blue-700 dark:text-blue-300')}`}>
                        {districtCourts.length}개
                      </span>
                    </div>

                    <div className="divide-y divide-blue-100 dark:divide-blue-900/40">
                      {districtCourts.map((court) => (
                        <div
                          key={court.SVCID}
                          className={`p-4 ${themeClass('hover:bg-blue-50/60 dark:hover:bg-blue-950/30', 'hover:bg-blue-50/50 dark:hover:bg-blue-950/30')}`}
                        >
                          <div className="flex items-start justify-between gap-3 mb-2">
                            <div className="flex-1 min-w-0">
                              <h3 className={`font-bold text-sm mb-1 ${themeClass('text-black dark:text-slate-100', 'text-gray-900 dark:text-slate-100')} `}>
                                {court.SVCNM}
                              </h3>
                              <p className={`text-xs ${themeClass('text-black/60 dark:text-slate-400', 'text-gray-500 dark:text-slate-400')} `}>
                                {court.PLACENM}{(hasTodayOnlyStatus(court) || court.SVCSTATNM === TEMPORARY_CLOSURE_STATUS) && ` · ${getStatusLabel(court)}`}
                              </p>
                            </div>
                            {court.SVCURL && (
                              <a
                                href={court.SVCURL}
                                target="_blank"
                                rel="noopener noreferrer"
                                className={`px-3 py-1.5 text-xs font-bold whitespace-nowrap transition-all ${themeClass(
                                  'bg-[#93c5fd] text-black border-2 border-black rounded-[5px] shadow-[2px_2px_0px_0px_#000] hover:translate-x-[2px] hover:translate-y-[2px] hover:shadow-none',
                                  'bg-blue-100 text-blue-700 rounded-lg hover:bg-blue-200'
                                )}`}
                              >
                                외부 사이트 예약
                              </a>
                            )}
                          </div>

                          <div className="grid grid-cols-2 gap-2 text-xs">
                            <div>
                              <span className={`${themeClass('text-black/60 dark:text-slate-400', 'text-gray-500 dark:text-slate-400')}`}>
                                이용료
                              </span>
                              <p className={`font-bold ${themeClass('text-black dark:text-slate-100', 'text-gray-900 dark:text-slate-100')}`}>
                                {court.PAYATNM}
                              </p>
                            </div>
                            <div>
                              <span className={`${themeClass('text-black/60 dark:text-slate-400', 'text-gray-500 dark:text-slate-400')}`}>
                                운영시간
                              </span>
                              <p className={`font-bold ${themeClass('text-black dark:text-slate-100', 'text-gray-900 dark:text-slate-100')}`}>
                                {court.V_MIN || '-'} ~ {court.V_MAX || '-'}
                              </p>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>
    </div>
    </PullToRefresh>
  );
}
