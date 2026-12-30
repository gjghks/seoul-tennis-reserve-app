import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ services: [] as unknown[], tables: {} as Record<string, unknown[]>, send: vi.fn(), upsert: vi.fn() }));
vi.mock('@/lib/seoulApi', () => ({ fetchTennisDataWithStatuses: async () => m.services }));
vi.mock('@/lib/cronAuth', () => ({ verifyCronSecret: () => true }));
vi.mock('@/lib/webPush', () => ({ getWebPush: () => ({ sendNotification: m.send }), isSubscriptionGone: () => false }));
vi.mock('@/lib/supabaseServer', () => ({
  createServiceRoleClient: () => ({
    from: (table: string) => {
      let rows = (m.tables[table] ?? []) as Record<string, unknown>[];
      const query = {
        select: () => query,
        eq: (col: string, v: unknown) => { rows = rows.filter((r) => r[col] === v); return query; },
        in: (col: string, v: unknown[]) => { rows = rows.filter((r) => v.includes(r[col])); return query; },
        upsert: async (v: unknown) => { m.upsert(v); return { error: null }; },
        then: (resolve: (v: unknown) => void) => resolve({ data: rows, error: null }),
      };
      return query;
    },
  }),
}));

const court = (SVCID: string, SVCNM: string, SVCSTATNM = '접수중', RCPTBGNDT = '2026-12-25 10:00:00.0') =>
  ({ SVCID, SVCNM, SVCSTATNM, RCPTBGNDT, AREANM: '중구', PLACENM: '장충테니스장', SVCURL: 'https://x' });
const alert = (user_id: string, target_id: string, target_name: string) =>
  ({ user_id, target_id, target_name, alert_type: 'favorite_available', enabled: true, district_slug: 'jung-gu', place_name: '장충테니스장' });
const run = async () => (await import('./route')).GET(new Request('http://x'));
const bodies = () => m.send.mock.calls.map(([sub, payload]) => [sub.endpoint, JSON.parse(payload).body, JSON.parse(payload).url]);

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-25T10:05:00+09:00'), toFake: ['Date'] });
  m.send.mockReset().mockResolvedValue({});
  m.tables = {
    court_status_cache: [{ svc_id: 'OLD', status: '예약마감' }],
    push_subscriptions: ['u1', 'u2'].map((user_id) => ({ user_id, endpoint: user_id, keys_p256dh: '', keys_auth: '' })),
    alert_settings: [alert('u1', 'OLD', '12/16~12/31장충테니스장 7번코트(주말 및 공휴일)')],
  };
});
afterEach(() => vi.useRealTimers());

it('notifies when the next round of the saved court opens under a new SVCID', async () => {
  m.services = [court('NEW7', '1/1~1/15장충테니스장 7번코트(주말 및 공휴일)'), court('NEW8', '1/1~1/15장충테니스장 8번코트(주말 및 공휴일)')];
  await run();
  expect(bodies()).toEqual([['u1', '1/1~1/15장충테니스장 7번코트(주말 및 공휴일) 예약 접수가 시작되었습니다', '/jung-gu/NEW7']]);
});

it('sends one push per member for several courts of a facility', async () => {
  m.tables.alert_settings.push(alert('u1', 'OLD8', '12/16~12/31장충테니스장 8번코트(주말 및 공휴일)'), alert('u2', 'OLD8', '12/16~12/31장충테니스장 8번코트(주말 및 공휴일)'));
  m.services = [court('NEW7', '1/1~1/15장충테니스장 7번코트(주말 및 공휴일)'), court('NEW8', '1/1~1/15장충테니스장 8번코트(주말 및 공휴일)')];
  await run();
  expect(bodies().map(([user, body]) => [user, body.includes('2건')])).toEqual([['u1', true], ['u2', false]]);
});

it('still notifies when the same round reopens, and stays quiet when nothing changed', async () => {
  m.services = [court('OLD', '12/16~12/31장충테니스장 7번코트(주말 및 공휴일)', '접수중', '2026-12-10 10:00:00.0')];
  await run();
  expect(m.send).toHaveBeenCalledTimes(1);
  m.tables.court_status_cache = [{ svc_id: 'OLD', status: '접수중' }];
  await run();
  expect(m.send).toHaveBeenCalledTimes(1);
});

it('sends nothing on a first run with an empty status record', async () => {
  m.tables.court_status_cache = [];
  m.services = [court('NEW7', '1/1~1/15장충테니스장 7번코트(주말 및 공휴일)')];
  await run();
  expect(m.send).not.toHaveBeenCalled();
});
