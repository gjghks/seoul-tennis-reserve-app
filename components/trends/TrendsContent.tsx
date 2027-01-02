'use client';

import { useState, useCallback, useEffect, useRef, Fragment } from 'react';
import PullToRefresh from 'react-simple-pull-to-refresh';
import useSWR from 'swr';
import { useTheme } from '@/contexts/ThemeContext';
import { useThemeClass } from '@/lib/cn';
import { useInView } from '@/lib/hooks/useInView';
import HeatmapChart from './HeatmapChart';

interface DailyTrend {
  day: string;
  total_courts: number;
  available_courts: number;
  booked_courts: number;
  booking_rate: number;
}

/** full: 마감 ÷ (접수 중 + 마감), notOpen: 접수 중이 아닌 회차 ÷ 전체(정확한 기록이 쌓이기 전) */
type RateBasis = 'full' | 'notOpen';

interface TrendsData {
  basis?: RateBasis;
  dailyTrends: DailyTrend[];
  period: { from: string; to: string; days: number };
  hasHistory: boolean;
}

interface HeatmapCell {
  avgBookingRate: number;
  sampleCount: number;
}

interface HeatmapData {
  basis?: RateBasis;
  heatmap: Record<number, Record<string, HeatmapCell>>;
  insights: {
    bestTimeToBook: { day: string; timeSlot: string; avgRate: number };
    worstTimeToBook: { day: string; timeSlot: string; avgRate: number };
    weekdayAvg: number;
    weekendAvg: number;
  } | null;
  hasData: boolean;
}

const TIME_SLOT_KOREAN: Record<string, string> = {
  morning: '아침',
  afternoon: '오후',
  evening: '저녁',
  night: '밤',
};

const fetcher = async (url: string) => {
  try {
    const r = await fetch(url);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const d = await r.json();
    if (d.error) throw new Error(d.error);
    return d;
  } catch (error) {
    throw error instanceof Error ? error : new Error('Failed to fetch trends data');
  }
};

const BASIS_NOTE: Record<RateBasis, string> = {
  full: '예약 기간인 회차 가운데 마감된 비율입니다. 서울시 자료가 하루 두 번만 바뀌어 시간대별 차이는 실제보다 작게 나올 수 있습니다.',
  notOpen: '접수 중이 아닌 회차의 비율입니다. 마감된 회차뿐 아니라 접수 전이거나 이미 끝난 회차도 포함하므로 경쟁률과는 다릅니다.',
};

const PERIOD_OPTIONS = [7, 14, 30] as const;

export default function TrendsContent() {
  const { isNeoBrutalism } = useTheme();
  const themeClass = useThemeClass();
  const [days, setDays] = useState<number>(7);

  const { data, error, isLoading, mutate } = useSWR<TrendsData>(
    `/api/trends?days=${days}`,
    fetcher,
    { revalidateOnFocus: false }
  );

  const { data: heatmapData, mutate: mutateHeatmap } = useSWR<HeatmapData>(
    `/api/trends?analysis=heatmap&days=${days}`,
    fetcher,
    { revalidateOnFocus: false }
  );

  const handleRefresh = useCallback(async () => {
    await Promise.all([mutate(), mutateHeatmap()]);
  }, [mutate, mutateHeatmap]);

  const cardClass = isNeoBrutalism
    ? 'bg-white dark:bg-slate-800 border-2 border-black dark:border-[#f1f3f8] rounded-[5px] shadow-[3px_3px_0px_0px_#000] dark:shadow-[3px_3px_0px_0px_#f1f3f8]'
    : 'bg-white dark:bg-slate-800 rounded-2xl border border-gray-100 dark:border-slate-800';

  return (
    <PullToRefresh
      onRefresh={handleRefresh}
      pullingContent={
        <div className={`flex items-center justify-center py-4 ${themeClass('text-black dark:text-slate-100 font-bold', 'text-green-700 dark:text-green-400')}`}>
          <span>↓ 당겨서 새로고침</span>
        </div>
      }
      refreshingContent={
        <div className={`flex items-center justify-center py-4 ${themeClass('text-black dark:text-slate-100 font-bold', 'text-green-700 dark:text-green-400')}`}>
          <svg className="animate-spin h-5 w-5 mr-2" viewBox="0 0 24 24" aria-hidden="true">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
          </svg>
          <span>새로고침 중...</span>
        </div>
      }
    >
    <div className={`min-h-screen scrollbar-hide ${themeClass('bg-nb-bg', 'bg-gray-50 dark:bg-slate-900')}`}>
      <div className="container mx-auto px-4 py-6 max-w-4xl">
        <div className="mb-6">
          <h1 className={`text-2xl mb-2 ${themeClass('font-black text-black dark:text-slate-100 uppercase tracking-tight', 'font-bold text-gray-900 dark:text-slate-100')}`}>
            {isNeoBrutalism ? '📊 예약 현황 추이' : '예약 현황 추이'}
          </h1>
          <p className={themeClass('text-black/60 dark:text-slate-400', 'text-gray-500 dark:text-slate-400')}>
            접수 현황이 요일별·날짜별로 어떻게 달라지는지 확인하세요
          </p>
        </div>

        <div className="flex gap-2 mb-6">
          {PERIOD_OPTIONS.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setDays(p)}
              className={`px-4 py-2 text-sm font-medium transition-all ${
                days === p
                  ? isNeoBrutalism
                    ? 'bg-black text-white border-2 border-black rounded-[5px]'
                    : 'bg-green-600 text-white rounded-lg'
                  : isNeoBrutalism
                    ? 'bg-white dark:bg-slate-800 border-2 border-black dark:border-[#f1f3f8] rounded-[5px] text-black dark:text-slate-100 hover:bg-gray-100 dark:hover:bg-slate-700'
                    : 'bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-lg text-gray-600 dark:text-slate-300 hover:border-green-300'
              }`}
            >
              {p}일
            </button>
          ))}
        </div>

        {isLoading && (
          <div className={`${cardClass} p-6 mb-6`}>
            <div className="space-y-4">
              {['s1','s2','s3','s4','s5','s6','s7','s8'].map((id) => (
                <div key={id} className="flex items-center gap-3">
                  <div className="w-16 h-4 skeleton rounded" />
                  <div className="flex-1 h-6 skeleton rounded" />
                  <div className="w-10 h-4 skeleton rounded" />
                </div>
              ))}
            </div>
          </div>
        )}

        {error && (
          <div className={`${cardClass} p-6 mb-6 text-center`}>
            <p className={themeClass('text-black/60 dark:text-slate-400', 'text-gray-500 dark:text-slate-400')}>데이터를 불러오는 데 실패했습니다.</p>
            <button
              type="button"
              onClick={handleRefresh}
              className={`mt-3 px-4 py-2 text-sm ${themeClass('btn-nb btn-nb-primary', 'btn btn-primary')}`}
            >
              다시 시도
            </button>
          </div>
        )}

        {data && !isLoading && (
          <Fragment key={days}>
            {heatmapData?.hasData && heatmapData.insights ? (
              <div className={`${cardClass} overflow-hidden mb-6`}>
                <div className={isNeoBrutalism ? 'p-5 border-b-2 border-black dark:border-[#f1f3f8]' : 'p-5 border-b border-gray-100 dark:border-slate-800'}>
                  <h2 className={`font-bold flex items-center gap-2 ${themeClass('text-black dark:text-slate-100 font-black', 'text-gray-900 dark:text-slate-100')}`}>
                    {isNeoBrutalism ? (
                      <span className="w-6 h-6 bg-[#facc15] border-2 border-black rounded-[3px] flex items-center justify-center text-xs">📊</span>
                    ) : (
                      <svg className="w-5 h-5 text-green-700 dark:text-green-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zm10 0a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zm10 0a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z" />
                      </svg>
                    )}
                    요일별 접수 현황
                  </h2>
                </div>
                <div className="p-5">
                  <p className={`mb-4 text-xs ${themeClass('text-black/60 dark:text-slate-400', 'text-gray-500 dark:text-slate-400')}`}>{BASIS_NOTE[heatmapData.basis ?? 'notOpen']}</p>
                  <HeatmapChart data={heatmapData.heatmap} rateLabel={heatmapData.basis === 'full' ? '마감률' : '접수 중이 아닌 회차'} />
                </div>

                <div className={`px-5 pb-5 space-y-2 ${themeClass('border-t-2 border-black dark:border-[#f1f3f8] pt-4', 'border-t border-gray-100 dark:border-slate-800 pt-4')}`}>
                  <div className={`flex items-start gap-2 text-sm ${themeClass('text-black dark:text-slate-200', 'text-gray-700 dark:text-slate-200')}`}>
                    <span className={`shrink-0 w-5 h-5 flex items-center justify-center rounded-full text-xs ${themeClass('bg-[#a3e635] text-black border border-black font-bold', 'bg-green-100 text-green-700')}`}>
                      {isNeoBrutalism ? '✓' : '✓'}
                    </span>
                    <span>
                      비율이 가장 낮은 때:{' '}
                      <strong className={themeClass('font-black', 'font-semibold text-green-700 dark:text-green-400')}>
                        {heatmapData.insights.bestTimeToBook.day}요일 {TIME_SLOT_KOREAN[heatmapData.insights.bestTimeToBook.timeSlot]}
                      </strong>
                      {' '}(평균 {heatmapData.insights.bestTimeToBook.avgRate}%)
                    </span>
                  </div>

                  <div className={`flex items-start gap-2 text-sm ${themeClass('text-black dark:text-slate-200', 'text-gray-700 dark:text-slate-200')}`}>
                    <span className={`shrink-0 w-5 h-5 flex items-center justify-center rounded-full text-xs ${themeClass('bg-[#fca5a5] text-black border border-black font-bold', 'bg-red-100 text-red-700')}`}>
                      !
                    </span>
                    <span>
                      비율이 가장 높은 때:{' '}
                      <strong className={themeClass('font-black', 'font-semibold text-red-600 dark:text-red-400')}>
                        {heatmapData.insights.worstTimeToBook.day}요일 {TIME_SLOT_KOREAN[heatmapData.insights.worstTimeToBook.timeSlot]}
                      </strong>
                      {' '}(평균 {heatmapData.insights.worstTimeToBook.avgRate}%)
                    </span>
                  </div>

                  <div className={`flex items-center gap-3 text-sm pt-1 ${themeClass('text-black/70 dark:text-slate-300', 'text-gray-500 dark:text-slate-400')}`}>
                    <span>주중 평균 <strong className={themeClass('font-black text-black dark:text-slate-100', 'font-semibold text-gray-700 dark:text-slate-200')}>{heatmapData.insights.weekdayAvg}%</strong></span>
                    <span className={themeClass('text-black/30 dark:text-slate-600', 'text-gray-300 dark:text-slate-600')}>|</span>
                    <span>주말 평균 <strong className={themeClass('font-black text-black dark:text-slate-100', 'font-semibold text-gray-700 dark:text-slate-200')}>{heatmapData.insights.weekendAvg}%</strong></span>
                  </div>
                </div>
              </div>
            ) : !heatmapData?.hasData && heatmapData !== undefined ? (
              <div className={`${cardClass} p-6 mb-6`}>
                <div className="flex items-start gap-3">
                  <div className={`w-10 h-10 shrink-0 flex items-center justify-center rounded-full ${themeClass('bg-[#facc15] border-2 border-black', 'bg-blue-50')}`}>
                    <span className="text-lg">📊</span>
                  </div>
                  <div>
                    <h3 className={`font-bold mb-1 ${themeClass('text-black dark:text-slate-100', 'text-gray-900 dark:text-slate-100')}`}>요일별 패턴 데이터 수집 중</h3>
                    <p className={`text-sm ${themeClass('text-black/60 dark:text-slate-400', 'text-gray-500 dark:text-slate-400')}`}>
                      하루 4회 데이터가 수집되면 요일·시간대별 예약 패턴 분석이 활성화됩니다.
                    </p>
                  </div>
                </div>
              </div>
            ) : null}

            {data.hasHistory ? (
              <div className={`${cardClass} overflow-hidden mb-6`}>
                <div className={isNeoBrutalism ? 'p-5 border-b-2 border-black dark:border-[#f1f3f8]' : 'p-5 border-b border-gray-100 dark:border-slate-800'}>
                  <h2 className={`font-bold flex items-center gap-2 ${themeClass('text-black dark:text-slate-100 font-black', 'text-gray-900 dark:text-slate-100')}`}>
                    {isNeoBrutalism ? (
                      <span className="w-6 h-6 bg-[#facc15] border-2 border-black rounded-[3px] flex items-center justify-center text-xs">📈</span>
                    ) : (
                      <svg className="w-5 h-5 text-green-700 dark:text-green-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6" />
                      </svg>
                    )}
                    일별 추이
                  </h2>
                </div>
                <div className="p-5">
                  <p className={`mb-4 text-xs ${themeClass('text-black/60 dark:text-slate-400', 'text-gray-500 dark:text-slate-400')}`}>{BASIS_NOTE[data.basis ?? 'notOpen']}</p>
                  <TrendTimeline trends={data.dailyTrends} isNeoBrutalism={isNeoBrutalism} />
                </div>
              </div>
            ) : (
              <div className={`${cardClass} p-6 mb-6`}>
                <div className="flex items-start gap-3">
                  <div className={`w-10 h-10 shrink-0 flex items-center justify-center rounded-full ${themeClass('bg-[#facc15] border-2 border-black', 'bg-blue-50')}`}>
                    <span className="text-lg">📋</span>
                  </div>
                  <div>
                    <h3 className={`font-bold mb-1 ${themeClass('text-black dark:text-slate-100', 'text-gray-900 dark:text-slate-100')}`}>데이터 수집 중</h3>
                    <p className={`text-sm ${themeClass('text-black/60 dark:text-slate-400', 'text-gray-500 dark:text-slate-400')}`}>
                      하루 네 번 예약 현황을 기록하고 있습니다. 이틀 이상 쌓이면 일별 추이가 표시됩니다.
                    </p>
                  </div>
                </div>
              </div>
            )}
          </Fragment>
        )}
      </div>
    </div>
    </PullToRefresh>
  );
}

function TrendTimeline({ trends, isNeoBrutalism }: { trends: DailyTrend[]; isNeoBrutalism: boolean }) {
  const { ref, inView } = useInView();
  const scrollRef = useRef<HTMLDivElement>(null);

  // 날이 많아 넘치면 가장 최근 날부터 보여준다.
  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollLeft = scrollRef.current.scrollWidth;
  }, [trends]);

  const timeline = trends.slice(-30);

  if (timeline.length < 2) {
    return <p className={isNeoBrutalism ? 'text-black/60 dark:text-slate-400' : 'text-gray-500 dark:text-slate-400'}>데이터가 충분하지 않습니다.</p>;
  }

  const maxRate = Math.max(...timeline.map(t => t.booking_rate), 100);
  const chartHeight = 120;

  return (
    // 안쪽 줄은 옆으로 밀리면 화면 밖에 놓이므로, 밀리지 않는 바깥 상자로 화면에 들어왔는지 본다.
    <div ref={ref}>
      <div ref={scrollRef} className="overflow-x-auto scrollbar-hide">
        <div className="flex items-end gap-1" style={{ height: chartHeight }}>
          {timeline.map((point, i) => {
            const height = (point.booking_rate / maxRate) * chartHeight;
            const date = new Date(point.day + 'T00:00:00');
            const label = `${date.getMonth() + 1}/${date.getDate()}`;
            return (
              <div key={point.day} className="flex-1 flex flex-col items-center justify-end gap-1" style={{ height: chartHeight }}>
                <span className={`text-[10px] ${isNeoBrutalism ? 'font-bold text-black dark:text-slate-100' : 'text-gray-500 dark:text-slate-400'}`}>
                  {point.booking_rate}%
                </span>
                <div
                  className={`w-full min-w-[12px] rounded-t ${
                    isNeoBrutalism
                      ? `border border-black ${point.booking_rate >= 70 ? 'bg-[#fca5a5]' : point.booking_rate >= 40 ? 'bg-[#facc15]' : 'bg-[#a3e635]'}`
                      : point.booking_rate >= 70 ? 'bg-red-400' : point.booking_rate >= 40 ? 'bg-yellow-400' : 'bg-green-400'
                  } ${inView ? 'anim-bar-y' : 'scale-y-0'}`}
                  style={{
                    height: Math.max(height, 4),
                    transformOrigin: 'center bottom',
                    animationDelay: `${i * 35}ms`,
                  }}
                />
                {/* 적지 않는 날도 자리는 남겨 막대 밑이 나란하게 한다. */}
                <span className={`text-[9px] leading-none mt-0.5 whitespace-nowrap ${i % Math.max(1, Math.floor(timeline.length / 7)) === 0 ? '' : 'invisible'} ${isNeoBrutalism ? 'text-black/60 dark:text-slate-400' : 'text-gray-500 dark:text-slate-400'}`}>
                  {label}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
