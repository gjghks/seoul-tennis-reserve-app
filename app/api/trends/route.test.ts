// @vitest-environment node
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ full: { data: [] as { day: string }[] | null, error: null as unknown }, calls: [] as { p_since: string; p_district?: string }[] }));
vi.mock('@/lib/supabaseServer', () => ({
  createAnonSupabaseClient: () => {
    const query = { select: () => query, order: () => query, limit: () => query, maybeSingle: async () => ({ data: { snapshot_at: 'T' } }) };
    return {
      from: () => query,
      rpc: async (name: string, params: { p_since: string; p_district?: string }) => {
        if (name === 'get_full_rates') {
          m.calls.push(params);
          return { ...m.full, data: m.full.data?.filter((row) => row.day >= params.p_since.slice(0, 10)) ?? null };
        }
        if (name === 'get_heatmap_data') return { data: [{ day_of_week: 1, time_slot: 'morning', avg_booking_rate: 60, sample_count: 9 }], error: null };
        return { data: [{ day: '2027-01-01', total_courts: 10, available_courts: 4, booked_courts: 6, booking_rate: 60 }], error: null };
      },
    };
  },
}));

import { GET } from './route';

const get = async (query = '') => (await GET(new NextRequest(`http://x/api/trends${query}`))).json();
// 2027-01-01은 금요일
const days = (count: number) => Array.from({ length: count }, (_, i) => ['morning', 'evening'].map((time_slot) => ({ day: `2027-01-0${i + 1}`, time_slot, open_courts: 60, full_courts: time_slot === 'morning' ? 20 : 60 }))).flat();

beforeEach(() => { vi.useFakeTimers({ now: new Date('2027-01-08T20:00:00+09:00'), toFake: ['Date'] }); m.calls = []; m.full = { data: [], error: null }; vi.spyOn(console, 'error').mockImplementation(() => {}); });

afterEach(() => { vi.useRealTimers(); });

it('기록이 모자라면 예전 비율을 그대로 쓰고 그 사실을 알린다', async () => {
  m.full = { data: days(6), error: null };
  expect(await get()).toMatchObject({ basis: 'notOpen', lastSnapshotAt: 'T', dailyTrends: [{ booking_rate: 60 }] });
  expect(await get('?analysis=heatmap')).toMatchObject({ basis: 'notOpen', heatmap: { 1: { morning: { avgBookingRate: 60 } } } });
});

it('읽지 못하면 다른 계산으로 대신하지 않고 오류로 답한다', async () => {
  m.full = { data: null, error: { message: 'x' } };
  for (const query of ['', '?analysis=heatmap']) expect((await GET(new NextRequest(`http://x/api/trends${query}`))).status).toBe(500);
});

it('고른 기간에 기록이 빈 날이 있거나 기간이 짧아도 계산 방식은 바뀌지 않는다', async () => {
  m.full = { data: days(8).filter((row) => row.day !== '2027-01-05'), error: null };
  const short = await get('?days=3&district=중구');
  expect(short.basis).toBe('full');
  expect(short.dailyTrends.map((row: { day: string }) => row.day)).toEqual(['2027-01-06', '2027-01-07', '2027-01-08']);
  expect(m.calls.map((call) => call.p_district)).toEqual([undefined, '중구']);
});

it('7일이 쌓이면 접수 중이거나 마감된 회차만으로 마감률을 계산한다', async () => {
  m.full = { data: days(7), error: null };
  const daily = await get();
  expect(daily.basis).toBe('full');
  expect(daily.dailyTrends).toHaveLength(7);
  expect(daily.dailyTrends[0]).toEqual({ day: '2027-01-01', total_courts: 200, available_courts: 120, booked_courts: 80, booking_rate: 40 });
  const heat = await get('?analysis=heatmap');
  expect(heat.heatmap[5]).toMatchObject({ morning: { avgBookingRate: 25, sampleCount: 1 }, evening: { avgBookingRate: 50 }, night: { sampleCount: 0 } });
  expect(heat.insights).toMatchObject({ bestTimeToBook: { avgRate: 25 }, worstTimeToBook: { avgRate: 50 } });
});
