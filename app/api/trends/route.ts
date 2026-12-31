import { NextRequest, NextResponse } from 'next/server';
import { createAnonSupabaseClient } from '@/lib/supabaseServer';

const DAY_NAMES = ['일', '월', '화', '수', '목', '금', '토'];
const TIME_SLOTS = ['morning', 'afternoon', 'evening', 'night'] as const;

type TimeSlot = (typeof TIME_SLOTS)[number];

// 실제 마감 수(full_courts)는 2026-12-31 18시부터 기록한다. 이만큼 쌓이기 전에는 예전 비율(접수 중이 아닌 회차)을 쓴다.
const MIN_FULL_RATE_DAYS = 7;

interface FullRateRow {
  day: string;
  time_slot: string;
  open_courts: number;
  full_courts: number;
}

interface HeatmapRow {
  day_of_week: number;
  time_slot: string;
  avg_booking_rate: number;
  sample_count: number;
}

/**
 * 접수 중이거나 마감된 회차 가운데 마감된 비율. 기록이 모자라면 null.
 * 고른 기간이나 지역에 따라 계산 방식이 달라지지 않도록, 충분한지는 서울 전체의 최근 기록으로 정한다.
 */
async function fetchFullRates(supabase: ReturnType<typeof createAnonSupabaseClient>, since: Date, district: string | null): Promise<FullRateRow[] | null> {
  const query = async (from: Date, area: string | null) => {
    const { data, error } = await supabase.rpc('get_full_rates', { p_since: from.toISOString(), ...(area ? { p_district: area } : {}) });
    if (error) throw new Error(`Full rates query error: ${error.message}`);
    return (data ?? []) as FullRateRow[];
  };
  const recorded = await query(new Date(Date.now() - 60 * 24 * 60 * 60 * 1000), null);
  if (new Set(recorded.map((row) => row.day)).size < MIN_FULL_RATE_DAYS) return null;
  return (await query(since, district)).filter((row) => row.open_courts + row.full_courts > 0);
}

function sumRates(rows: FullRateRow[], keyOf: (row: FullRateRow) => string) {
  const groups = new Map<string, { open: number; full: number; count: number }>();
  for (const row of rows) {
    const group = groups.get(keyOf(row)) ?? { open: 0, full: 0, count: 0 };
    groups.set(keyOf(row), { open: group.open + row.open_courts, full: group.full + row.full_courts, count: group.count + 1 });
  }
  return Array.from(groups, ([key, { open, full, count }]) => ({ key, open, full, count, rate: Math.round((full / (open + full)) * 100) }));
}

interface HeatmapCell {
  avgBookingRate: number;
  sampleCount: number;
}

interface HeatmapInsights {
  bestTimeToBook: { day: string; timeSlot: string; avgRate: number };
  worstTimeToBook: { day: string; timeSlot: string; avgRate: number };
  weekdayAvg: number;
  weekendAvg: number;
}

export async function GET(request: NextRequest) {
  try {
    return await getTrends(request);
  } catch (error) {
    console.error('Trends error:', error);
    return NextResponse.json({ error: 'Failed to fetch trends' }, { status: 500 });
  }
}

async function getTrends(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const district = searchParams.get('district');
  const days = Math.min(Number(searchParams.get('days')) || 7, 30);
  const analysis = searchParams.get('analysis');

  const since = new Date();
  since.setDate(since.getDate() - days);

  const supabase = createAnonSupabaseClient();

  if (analysis === 'heatmap') {
    return handleHeatmapAnalysis(supabase, since, district);
  }

  const rpcParams: { p_since: string; p_district?: string } = {
    p_since: since.toISOString(),
  };
  if (district) {
    rpcParams.p_district = district;
  }

  const [{ data: trendsData, error: trendsError }, { data: lastSnapshot }, fullRates] = await Promise.all([
    supabase.rpc('get_daily_trends', rpcParams),
    supabase.from('reservation_snapshots').select('snapshot_at').order('snapshot_at', { ascending: false }).limit(1).maybeSingle(),
    fetchFullRates(supabase, since, district),
  ]);

  if (trendsError) {
    console.error('Daily trends query error:', trendsError);
    return NextResponse.json({ error: 'Failed to fetch trends' }, { status: 500 });
  }

  const dailyTrends = fullRates ? sumRates(fullRates, (row) => row.day).map(({ key, open, full, rate }) => ({
    day: key,
    total_courts: open + full,
    available_courts: open,
    booked_courts: full,
    booking_rate: rate,
  })) : (trendsData ?? []) as Array<{
    day: string;
    total_courts: number;
    available_courts: number;
    booked_courts: number;
    booking_rate: number;
  }>;

  return NextResponse.json({
    basis: fullRates ? 'full' : 'notOpen',
    dailyTrends,
    period: { from: since.toISOString(), to: new Date().toISOString(), days },
    hasHistory: dailyTrends.length >= 2,
    // deploy/check-health.sh가 기록이 멈췄는지 볼 때 읽는다.
    lastSnapshotAt: lastSnapshot?.snapshot_at ?? null,
  }, {
    headers: { 'Cache-Control': 'public, s-maxage=1800, stale-while-revalidate=3600' },
  });
}

async function handleHeatmapAnalysis(
  supabase: ReturnType<typeof createAnonSupabaseClient>,
  since: Date,
  district: string | null,
) {
  const rpcParams: { p_since: string; p_district?: string } = {
    p_since: since.toISOString(),
  };
  if (district) {
    rpcParams.p_district = district;
  }

  const [{ data, error }, fullRates] = await Promise.all([
    supabase.rpc('get_heatmap_data', rpcParams),
    fetchFullRates(supabase, since, district),
  ]);

  if (error) {
    console.error('Heatmap query error:', error);
    return NextResponse.json({ error: 'Failed to fetch heatmap data' }, { status: 500 });
  }

  const rows: HeatmapRow[] = fullRates
    ? sumRates(fullRates, (row) => `${new Date(`${row.day}T00:00:00Z`).getUTCDay()}|${row.time_slot}`).map(({ key, rate, count }) => ({
        day_of_week: Number(key.split('|')[0]),
        time_slot: key.split('|')[1],
        avg_booking_rate: rate,
        sample_count: count,
      }))
    : (data ?? []) as HeatmapRow[];

  if (rows.length === 0) {
    return NextResponse.json({ heatmap: {}, insights: null, hasData: false }, {
      headers: { 'Cache-Control': 'public, s-maxage=1800, stale-while-revalidate=3600' },
    });
  }

  const heatmap: Record<number, Record<string, HeatmapCell>> = {};

  for (let day = 0; day < 7; day++) {
    heatmap[day] = {};
    for (const slot of TIME_SLOTS) {
      heatmap[day][slot] = { avgBookingRate: 0, sampleCount: 0 };
    }
  }

  for (const row of rows) {
    if (heatmap[row.day_of_week]?.[row.time_slot]) {
      heatmap[row.day_of_week][row.time_slot] = {
        avgBookingRate: row.avg_booking_rate,
        sampleCount: row.sample_count,
      };
    }
  }

  let bestCell = { day: 0, slot: 'morning' as TimeSlot, rate: 101 };
  let worstCell = { day: 0, slot: 'morning' as TimeSlot, rate: -1 };
  let weekdayTotal = 0;
  let weekdayCount = 0;
  let weekendTotal = 0;
  let weekendCount = 0;

  for (let day = 0; day < 7; day++) {
    for (const slot of TIME_SLOTS) {
      const cell = heatmap[day][slot];
      if (cell.sampleCount === 0) continue;

      if (cell.avgBookingRate < bestCell.rate) {
        bestCell = { day, slot, rate: cell.avgBookingRate };
      }
      if (cell.avgBookingRate > worstCell.rate) {
        worstCell = { day, slot, rate: cell.avgBookingRate };
      }

      const isWeekend = day === 0 || day === 6;
      if (isWeekend) {
        weekendTotal += cell.avgBookingRate;
        weekendCount++;
      } else {
        weekdayTotal += cell.avgBookingRate;
        weekdayCount++;
      }
    }
  }

  const insights: HeatmapInsights = {
    bestTimeToBook: {
      day: DAY_NAMES[bestCell.day],
      timeSlot: bestCell.slot,
      avgRate: bestCell.rate,
    },
    worstTimeToBook: {
      day: DAY_NAMES[worstCell.day],
      timeSlot: worstCell.slot,
      avgRate: worstCell.rate,
    },
    weekdayAvg: weekdayCount > 0 ? Math.round(weekdayTotal / weekdayCount) : 0,
    weekendAvg: weekendCount > 0 ? Math.round(weekendTotal / weekendCount) : 0,
  };

  return NextResponse.json({ basis: fullRates ? 'full' : 'notOpen', heatmap, insights, hasData: true }, {
    headers: { 'Cache-Control': 'public, s-maxage=1800, stale-while-revalidate=3600' },
  });
}
