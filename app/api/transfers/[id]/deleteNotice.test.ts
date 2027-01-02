// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

type Row = Record<string, unknown>;
let transfers: Row[];
let interests: Row[];
let readError: { message: string } | null;
const push = vi.fn();

vi.mock('@/lib/rateLimit', () => ({ createRateLimiter: () => async () => ({ success: true, resetTime: 0 }) }));
vi.mock('@/lib/pushNotification', () => ({ sendPushToUser: (...args: unknown[]) => push(...args) }));
// 조건을 실제로 적용하는 작은 DB. 글을 지우면 관심 표시도 함께 지워진다.
vi.mock('@/lib/supabaseServer', () => {
  const from = (table: string) => {
    const filters: ((row: Row) => boolean)[] = [];
    let deleting = false;
    const query = {
      select: () => query,
      delete: () => { deleting = true; return query; },
      eq: (k: string, v: unknown) => { filters.push((row) => row[k] === v); return query; },
      maybeSingle: async () => {
        const reading = table === 'transfer_interests';
        if (reading && readError) return { data: null, error: readError };
        const rows = (reading ? interests : transfers).filter((row) => filters.every((f) => f(row)));
        if (deleting) {
          transfers = transfers.filter((t) => !rows.includes(t));
          interests = interests.filter((i) => !rows.some((t) => t.id === i.transfer_id));
        }
        return { data: rows[0] ?? null, error: null };
      },
    };
    return query;
  };
  return { createServerSupabaseClient: async () => ({ from, auth: { getUser: async () => ({ data: { user: { id: 'me' } }, error: null }) } }) };
});

import { DELETE } from './route';

const remove = () => DELETE(new NextRequest('http://localhost/api/transfers/t', { method: 'DELETE' }), { params: Promise.resolve({ id: 't' }) });

beforeEach(() => {
  vi.clearAllMocks();
  readError = null;
  transfers = [{ id: 't', seller_id: 'me', status: 'reserved', play_date: '2999-01-10', play_time_start: '10:00', court_name: '코트' }];
  interests = [
    { transfer_id: 't', buyer_id: 'waiting', status: 'pending' },
    { transfer_id: 't', buyer_id: 'buyer', status: 'accepted' },
  ];
});

it('예약중인 글을 지우면 수락된 구매자에게만 한 번 알린다', async () => {
  expect((await remove()).status).toBe(200);
  await remove();
  expect(push.mock.calls).toEqual([['buyer', { title: '양도 취소', body: '판매자가 1월 10일 코트 양도를 취소했습니다', url: '/transfers' }]]);
});

it.each([
  ['끝난', { status: 'completed' }],
  ['취소된', { status: 'cancelled' }],
  ['경기가 지난', { play_date: '2020-01-10' }],
  ['남의', { seller_id: 'other' }],
])('%s 글이면 알리지 않는다', async (_, change) => {
  Object.assign(transfers[0], change);
  await remove();
  expect(push).not.toHaveBeenCalled();
});

it('누구에게 알릴지 읽지 못하면 글을 지우지 않는다', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  readError = { message: 'connection lost' };
  expect((await remove()).status).toBe(500);
  expect(transfers).toHaveLength(1);
  expect(push).not.toHaveBeenCalled();
});
