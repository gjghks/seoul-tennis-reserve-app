// @vitest-environment node
import { NextRequest } from 'next/server';
import { beforeEach, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ full: { data: [] as unknown[] | null, error: null as unknown } }));
vi.mock('@/lib/supabaseServer', () => ({
  createAnonSupabaseClient: () => {
    const query = { select: () => query, order: () => query, limit: () => query, maybeSingle: async () => ({ data: { snapshot_at: 'T' } }) };
    return {
      from: () => query,
      rpc: async (name: string) => {
        if (name === 'get_full_rates') return m.full;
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

beforeEach(() => { m.full = { data: [], error: null }; vi.spyOn(console, 'error').mockImplementation(() => {}); });

it.each([['기록이 모자람', { data: days(6), error: null }], ['읽지 못함', { data: null, error: { message: 'x' } }]])('%s: 예전 비율을 그대로 쓰고 그 사실을 알린다', async (_, full) => {
  m.full = full;
  expect(await get()).toMatchObject({ basis: 'notOpen', lastSnapshotAt: 'T', dailyTrends: [{ booking_rate: 60 }] });
  expect(await get('?analysis=heatmap')).toMatchObject({ basis: 'notOpen', heatmap: { 1: { morning: { avgBookingRate: 60 } } } });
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
