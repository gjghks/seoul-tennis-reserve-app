import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ services: [] as unknown[], tables: {} as Record<string, unknown[]>, send: vi.fn(), upsert: vi.fn(), fetch: vi.fn(), stale: false, partial: false, upsertError: null as unknown, failing: '' }));
vi.mock('@/lib/seoulApi', () => ({
  fetchTennisAvailability: async (maxAge: number, confirm: { previous: Map<string, string>; watch: (courts: unknown[]) => Set<string> }) => { m.fetch(maxAge, confirm.previous, [...confirm.watch(m.services)]); return m.services; },
  getServedDataMeta: () => ({ isStale: m.stale, isPartial: m.partial }),
}));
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
        upsert: async (v: unknown) => { m.upsert(v); return { error: m.upsertError }; },
        then: (resolve: (v: unknown) => void) => resolve(m.failing === table ? { data: null, error: { message: 'x' } } : { data: rows, error: null }),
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
  vi.resetModules();
  m.stale = false;
  m.partial = false;
  m.upsertError = null;
  m.failing = '';
  m.upsert.mockReset();
  m.fetch.mockReset();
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

const reopened = () => {
  m.tables.court_status_cache = [{ svc_id: 'OLD', status: '예약마감' }];
  m.services = [court('OLD', '12/16~12/31장충테니스장 7번코트(주말 및 공휴일)', '접수중', '2026-12-10 10:00:00.0')];
};

it('asks for data newer than the shared 30-minute cache', async () => {
  reopened();
  await run();
  expect(m.fetch.mock.lastCall?.[0]).toBeLessThanOrEqual(5 * 60_000);
  // 새로 열린 코트를 공식 페이지로 확인할 때 이전 상태가 필요하다.
  expect(m.fetch.mock.lastCall?.[1]).toEqual(new Map([['OLD', '예약마감']]));
});

it('asks for an official check only of courts that a member with a device is waiting for', async () => {
  reopened();
  m.services.push(court('OTHER', '1/1~1/15장충테니스장 1번코트(평일)'));
  await run();
  expect(m.fetch.mock.lastCall?.[2]).toEqual(['OLD']);
  m.tables.push_subscriptions = m.tables.push_subscriptions.filter((row) => (row as { user_id: string }).user_id !== 'u1');
  await run();
  expect(m.fetch.mock.lastCall?.[2]).toEqual([]);
});

it.each(['stale', 'partial'] as const)('neither compares nor records %s data', async (kind) => {
  reopened();
  m[kind] = true;
  const response = await run();
  expect(response.status).toBe(200);
  expect(m.send).not.toHaveBeenCalled();
  expect(m.upsert).not.toHaveBeenCalled();
});

it('sends nothing when the new status cannot be saved, so a push is never repeated', async () => {
  reopened();
  m.upsertError = { message: 'down' };
  expect((await run()).status).toBe(500);
  expect(m.send).not.toHaveBeenCalled();
});

it('says a cancelled slot is free instead of calling it a new opening', async () => {
  reopened();
  await run();
  expect(bodies()[0][1]).toContain('빈자리');
});

it('does not call it a cancelled slot when a suspended court resumes', async () => {
  reopened();
  m.tables.court_status_cache = [{ svc_id: 'OLD', status: '예약일시중지' }];
  await run();
  expect(bodies()[0][1]).toContain('지금 예약할 수 있습니다');
});

it('still announces another court of the facility within the hour', async () => {
  const name8 = '12/16~12/31장충테니스장 8번코트(주말 및 공휴일)';
  m.tables.alert_settings.push(alert('u1', 'OLD8', name8));
  reopened();
  await run();
  m.tables.court_status_cache.push({ svc_id: 'OLD8', status: '예약마감' });
  m.services.push(court('OLD8', name8, '접수중', '2026-12-10 10:00:00.0'));
  await run();
  expect(bodies().map(([, body]) => body)).toEqual([expect.stringContaining('7번코트'), `${name8}에 빈자리가 생겼습니다`]);
});

it('limits repeated free-slot pushes for a court to one an hour, but never holds back a new round', async () => {
  reopened();
  await run();
  await run();
  expect(m.send).toHaveBeenCalledTimes(1);
  m.services = [court('NEW7', '1/1~1/15장충테니스장 7번코트(주말 및 공휴일)')];
  await run();
  expect(m.send).toHaveBeenCalledTimes(2);
  vi.setSystemTime(new Date('2026-12-25T11:06:00+09:00'));
  reopened();
  await run();
  expect(m.send).toHaveBeenCalledTimes(3);
});

it('sends a held-back free-slot push after the hour if the court is still open, but only to that member', async () => {
  m.tables.alert_settings.push(alert('u2', 'OLD', '12/16~12/31장충테니스장 7번코트(주말 및 공휴일)'));
  const at = async (time: string, status: string, previous: string) => {
    vi.setSystemTime(new Date(`2026-12-25T${time}:00+09:00`));
    m.tables.court_status_cache = [{ svc_id: 'OLD', status: previous }];
    m.services = [court('OLD', '12/16~12/31장충테니스장 7번코트(주말 및 공휴일)', status, '2026-12-10 10:00:00.0')];
    m.send.mockClear();
    await run();
    return m.send.mock.calls.map(([sub]) => sub.endpoint);
  };
  expect(await at('10:02', '접수중', '예약마감')).toEqual(['u1', 'u2']);
  await at('10:12', '예약마감', '접수중');
  expect(await at('10:22', '접수중', '예약마감')).toEqual([]);
  expect(await at('10:32', '접수중', '접수중')).toEqual([]);
  expect(await at('11:12', '접수중', '접수중')).toEqual(['u1', 'u2']);
  expect(await at('12:22', '접수중', '접수중')).toEqual([]);
  // 보류한 사이에 다시 마감되면 보내지 않는다.
  expect(await at('12:32', '접수중', '예약마감')).toEqual(['u1', 'u2']);
  expect(await at('12:52', '접수중', '예약마감')).toEqual([]);
  await at('13:02', '예약마감', '접수중');
  expect(await at('13:42', '예약마감', '예약마감')).toEqual([]);
});

it.each(['push_subscriptions', 'alert_settings'])('기다리는 회원을 읽지 못하면(%s) 상태를 저장하지 않고 멈춰 다음 실행이 이어서 비교한다', async (table) => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  m.failing = table;
  m.services = [court('OLD', '12/16~12/31장충테니스장 7번코트(주말 및 공휴일)', '접수중', '2026-12-10 10:00:00.0')];
  expect((await run()).status).toBe(500);
  expect(m.fetch).not.toHaveBeenCalled();
  expect(m.upsert).not.toHaveBeenCalled();
  expect(m.send).not.toHaveBeenCalled();
});

it('빈자리 알림은 한 시간, 접수 시작 알림은 몇 시간이 지나면 버려진다', async () => {
  reopened();
  await run();
  expect(m.send.mock.lastCall?.[2]).toEqual({ TTL: 3600, urgency: 'high' });
  m.services = [court('NEW7', '1/1~1/15장충테니스장 7번코트(주말 및 공휴일)')];
  await run();
  expect(m.send.mock.lastCall?.[2]).toEqual({ TTL: 4 * 3600, urgency: 'high' });
});
