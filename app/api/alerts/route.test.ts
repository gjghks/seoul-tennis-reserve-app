// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

let existing: { id: string; enabled: boolean } | null;
const update = vi.fn();
const insert = vi.fn();
vi.mock('@/lib/rateLimit', () => ({ createRateLimiter: () => async () => ({ success: true, resetTime: 0 }) }));
vi.mock('@/lib/supabaseServer', () => ({
  createServerSupabaseClient: async () => {
    const query = {
      select: () => query,
      eq: () => query,
      update: (row: object) => { update(row); return query; },
      insert: (row: object) => { insert(row); return query; },
      maybeSingle: async () => ({ data: existing, error: null }),
      single: async () => ({ data: { id: 'a' }, error: null }),
    };
    return { from: () => query, auth: { getUser: async () => ({ data: { user: { id: 'me' } } }) } };
  },
}));

import { POST } from './route';

const post = (extra: object) => POST(new NextRequest('http://localhost/api/alerts', {
  method: 'POST',
  body: JSON.stringify({ alertType: 'favorite_available', targetId: 'S1', targetName: '코트', ...extra }),
}));

beforeEach(() => {
  existing = null;
  update.mockReset();
  insert.mockReset();
});

it.each([
  [true, true], [true, false], [false, true], [false, false],
])('저장된 값이 %s일 때 %s를 보내면 보낸 값으로 저장한다', async (stored, wanted) => {
  existing = { id: 'a', enabled: stored };
  expect((await post({ enabled: wanted })).status).toBe(200);
  expect(update).toHaveBeenCalledWith(expect.objectContaining({ enabled: wanted }));
});

it.each([true, false])('원하는 값을 보내지 않는 예전 화면은 지금처럼 뒤집는다 (%s)', async (stored) => {
  existing = { id: 'a', enabled: stored };
  await post({});
  expect(update).toHaveBeenCalledWith(expect.objectContaining({ enabled: !stored }));
});

it.each([{}, { enabled: true }])('없던 알림은 켠 상태로 만든다 %o', async (extra) => {
  expect((await post(extra)).status).toBe(201);
  expect(insert).toHaveBeenCalledWith(expect.objectContaining({ enabled: true }));
});

it('이미 지워진 알림을 끄면 새로 만들지 않는다', async () => {
  expect((await post({ enabled: false })).status).toBe(200);
  expect(insert).not.toHaveBeenCalled();
});

it('잘못된 값은 뒤집지 않고 거절한다', async () => {
  existing = { id: 'a', enabled: true };
  expect((await post({ enabled: 'true' })).status).toBe(400);
  expect(update).not.toHaveBeenCalled();
});
