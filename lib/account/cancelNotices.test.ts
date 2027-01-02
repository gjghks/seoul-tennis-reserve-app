// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { readCancelNotices } from './cancelNotices';

const LEAVER = 'leaver';
type Result = { data: unknown[] | null; error: unknown };

/** 표와 '탈퇴하는 회원이 어느 쪽인가'에 따라 정해 둔 답을 돌려주고, 쓰인 조건을 기록한다. */
function fakeClient(answers: Record<string, Result | Error>) {
  const filters: Record<string, string[]> = {};
  const client = {
    from(table: string) {
      const used: string[] = [];
      let side = '';
      const query = {
        select: () => query,
        eq(column: string, value: string) {
          if (value === LEAVER) side = column; else used.push(`${column}=${value}`);
          return query;
        },
        in(column: string, values: string[]) { used.push(`${column}=${values.join('|')}`); return query; },
        gte(column: string, value: string) { used.push(`${column}>=${value}`); return query; },
        abortSignal: () => query,
        then(resolve: (result: Result) => unknown, reject: (error: unknown) => unknown) {
          const key = `${table}/${side}`;
          filters[key] = used;
          const answer = answers[key] ?? { data: [], error: null };
          return (answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer)).then(resolve, reject);
        },
      };
      return query;
    },
  };
  return { client: client as unknown as SupabaseClient, filters };
}

const rows = (...data: unknown[]): Result => ({ data, error: null });
const post = (id: string, play_date: string, play_time_start: string) => ({ id, author_id: 'author', play_date, play_time_start, court_name: '코트A' });
const transfer = (id: string, play_date: string, play_time_start: string) => ({ id, seller_id: 'seller', play_date, play_time_start, court_name: '코트B' });

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2027-01-02T12:00:00+09:00') });
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

it('탈퇴하는 회원의 글과 수락된 신청 양쪽의 상대에게 보낼 알림을 만든다', async () => {
  const { client, filters } = fakeClient({
    'match_applications/match_posts.author_id': rows(
      { applicant_id: 'a1', match_posts: post('p1', '2027-01-05', '10:00') },
      { applicant_id: 'a2', match_posts: post('p1', '2027-01-05', '10:00') },
    ),
    'match_applications/applicant_id': rows({ applicant_id: LEAVER, match_posts: post('p2', '2027-01-05', '10:00') }),
    'transfer_interests/court_transfers.seller_id': rows({ buyer_id: 'b1', court_transfers: transfer('t1', '2027-02-03', '09:00:00') }),
    'transfer_interests/buyer_id': rows({ buyer_id: LEAVER, court_transfers: transfer('t2', '2027-02-03', '09:00') }),
  });

  const cancelled = { title: '매칭 취소', body: '1월 5일 코트A 매칭이 취소되었습니다', url: '/matching' };
  expect(await readCancelNotices(client, LEAVER)).toEqual([
    { userId: 'a1', payload: cancelled },
    { userId: 'a2', payload: cancelled },
    { userId: 'author', payload: { title: '매칭 참가 취소', body: '수락한 참가자가 신청을 취소했습니다. 모집 상태를 확인하세요', url: '/matching/p2' } },
    { userId: 'b1', payload: { title: '양도 취소', body: '판매자가 2월 3일 코트B 양도를 취소했습니다', url: '/transfers' } },
    { userId: 'seller', payload: { title: '양도 철회', body: '수락한 분이 철회했습니다. 다른 분을 선택할 수 있습니다', url: '/transfers/t2' } },
  ]);

  const match = ['status=accepted', 'match_posts.status=open|closed', 'match_posts.play_date>=2027-01-02'];
  const reserved = ['status=accepted', 'court_transfers.status=reserved', 'court_transfers.play_date>=2027-01-02'];
  expect(filters).toEqual({
    'match_applications/match_posts.author_id': match, 'match_applications/applicant_id': match,
    'transfer_interests/court_transfers.seller_id': reserved, 'transfer_interests/buyer_id': reserved,
  });
});

it('이미 시작했거나 시작 시각을 알 수 없는 약속은 알리지 않는다', async () => {
  const { client } = fakeClient({
    'match_applications/match_posts.author_id': rows(
      { applicant_id: 'a1', match_posts: post('p1', '2027-01-02', '12:00') },
      { applicant_id: 'a2', match_posts: post('p2', '2027-01-02', '12:01') },
      { applicant_id: 'a3', match_posts: post('p3', '2027-01-03', '오전') },
    ),
  });
  expect((await readCancelNotices(client, LEAVER)).map(({ userId }) => userId)).toEqual(['a2']);
});

it('일부 조회가 실패해도 오류를 던지지 않고 나머지를 알린다', async () => {
  const { client } = fakeClient({
    'match_applications/match_posts.author_id': { data: null, error: { code: '57014', message: 'timeout' } },
    'match_applications/applicant_id': new Error('network'),
    'transfer_interests/buyer_id': rows({ buyer_id: LEAVER, court_transfers: transfer('t2', '2027-02-03', '09:00') }),
  });
  expect((await readCancelNotices(client, LEAVER)).map(({ userId }) => userId)).toEqual(['seller']);
  expect(console.error).toHaveBeenCalledTimes(2);
});
