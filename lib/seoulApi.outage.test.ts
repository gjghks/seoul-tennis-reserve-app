// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EventEmitter } from 'node:events';

const MINUTE = 60_000;
const rows = Array.from({ length: 12 }, (_, i) => ({
  SVCID: `S${i}`, MINCLASSNM: '테니스장', SVCNM: `테니스장 ${i}`, AREANM: '강남구', SVCSTATNM: '접수중',
  RCPTBGNDT: '2026-12-01 09:00:00.0', RCPTENDDT: '2027-12-31 18:00:00.0',
}));
const SAVED_AT = '2027-01-01T00:00:00.000Z';

let seoul: 'up' | 'down' | 'hang' | 'partial' | 'slow';
let seoulCalls = 0;
vi.mock('node:http', () => ({
  default: {
    get: (url: string, opts: { timeout: number }, cb: (res: unknown) => void) => {
      seoulCalls++;
      const req = Object.assign(new EventEmitter(), { destroy: () => {} });
      const res = Object.assign(new EventEmitter(), { statusCode: 200, resume: () => {} });
      const isFirstPage = url.includes('/1/1000/');
      if (seoul === 'hang') setTimeout(() => req.emit('timeout'), opts.timeout);
      else if (seoul === 'down' || (seoul === 'partial' && !isFirstPage)) queueMicrotask(() => req.emit('error', new Error('down')));
      else setTimeout(() => {
        cb(res);
        res.emit('data', Buffer.from(JSON.stringify({ ListPublicReservationSport: { list_total_count: seoul === 'partial' ? 1500 : 12, row: rows } })));
        res.emit('end');
      }, seoul === 'slow' ? 4_000 : 0);
      return req;
    },
  },
}));

// DB는 진짜 클라이언트를 쓰고 네트워크만 바꾼다.
let isDbStalled = false;
let statusRows: object[] = [];
let snapshot: object | null = null;
const db = vi.fn(async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
  if (isDbStalled) return new Promise((_, reject) => init?.signal?.addEventListener('abort', () => reject(init.signal!.reason)));
  const url = String(input);
  if (url.includes('tennis_snapshot_cache')) return Response.json(init?.method === 'POST' ? null : snapshot ? [snapshot] : []);
  return Response.json(url.includes('svc_id=like.S') ? statusRows : []);
});
const reads = (part: string) => db.mock.calls.filter(([url, init]) => String(url).includes(part) && init?.method !== 'POST').length;

const limit = (ms: number) => {
  const controller = new AbortController();
  setTimeout(() => controller.abort(new Error('timeout')), ms);
  return controller.signal;
};

let api: typeof import('./seoulApi');
beforeEach(async () => {
  vi.resetModules();
  delete (globalThis as { __officialStatuses?: unknown }).__officialStatuses;
  vi.useFakeTimers({ now: new Date('2027-01-02T05:00:00+09:00') });
  vi.stubEnv('NODE_ENV', 'production');
  vi.stubEnv('SEOUL_OPEN_DATA_KEY', 'k');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://x.supabase.co');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'k');
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'k');
  vi.stubGlobal('fetch', db);
  vi.spyOn(AbortSignal, 'timeout').mockImplementation(limit);
  for (const level of ['error', 'warn', 'log'] as const) vi.spyOn(console, level).mockImplementation(() => {});
  db.mockClear();
  seoul = 'up';
  seoulCalls = 0;
  isDbStalled = false;
  statusRows = [];
  snapshot = null;
  api = await import('./seoulApi');
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

/** 답이 올 때까지 걸린 시간(ms)과 목록 */
async function timed<T>(call: () => Promise<T>) {
  const start = Date.now();
  let end = 0;
  const pending = call().then((value) => { end = Date.now(); return value; });
  while (!end && Date.now() - start < 2 * MINUTE) await vi.advanceTimersByTimeAsync(100);
  if (!end) throw new Error('no answer');
  return { ms: end - start, value: await pending };
}
const ids = (courts: { SVCID: string }[]) => courts.filter((c) => c.SVCID.startsWith('S')).length;

describe('서울시가 답하지 않을 때', () => {
  const saveSnapshot = () => { snapshot = { snapshot: rows, updated_at: SAVED_AT }; };

  it('한 번만 기다리고, 그 뒤에는 예전 목록을 바로 주며 1분쯤 뒤에 다시 묻는다', async () => {
    await timed(api.fetchTennisDataWithStatuses);
    const fetchedAt = api.getServedDataMeta().lastUpdatedAt;
    await vi.advanceTimersByTimeAsync(31 * MINUTE);
    seoul = 'hang';
    seoulCalls = 0;
    const [first, second] = await Promise.all([timed(api.fetchTennisDataWithStatuses), timed(api.fetchTennisDataWithStatuses)]);
    expect(Math.max(first.ms, second.ms)).toBeLessThan(9_000);
    expect(seoulCalls).toBe(1);
    expect(ids(first.value)).toBe(12);
    expect(api.getServedDataMeta()).toEqual({ lastUpdatedAt: fetchedAt, isStale: true, isPartial: false });

    expect((await timed(api.fetchTennisDataWithStatuses)).ms).toBeLessThan(200);
    await vi.advanceTimersByTimeAsync(40_000); // 재시도까지 끝난다
    expect(seoulCalls).toBe(3);
    expect((await timed(api.fetchTennisDataWithStatuses)).ms).toBeLessThan(200);
    expect(seoulCalls).toBe(3);

    await vi.advanceTimersByTimeAsync(MINUTE);
    expect((await timed(api.fetchTennisDataWithStatuses)).ms).toBeLessThan(3_500);
    expect(seoulCalls).toBe(4);
  });

  it('서울시가 돌아오면 다시 물은 요청부터 새 목록을 받는다', async () => {
    saveSnapshot();
    seoul = 'down';
    await timed(api.fetchTennisAvailability);
    expect(api.getServedDataMeta()).toEqual({ lastUpdatedAt: SAVED_AT, isStale: true, isPartial: false });
    await vi.advanceTimersByTimeAsync(2 * MINUTE);
    seoul = 'up';
    await timed(api.fetchTennisAvailability);
    expect(api.getServedDataMeta()).toMatchObject({ isStale: false, isPartial: false });
  });

  it('다시 시작된 뒤에는 저장해 둔 목록을 한 번만 읽어 함께 쓴다', async () => {
    saveSnapshot();
    seoul = 'hang';
    const answers = await Promise.all([1, 2, 3].map(() => timed(api.fetchTennisDataWithStatuses)));
    expect(answers.every(({ ms, value }) => ms < 9_000 && ids(value) === 12)).toBe(true);
    expect(api.getServedDataMeta().lastUpdatedAt).toBe(SAVED_AT);
    expect(reads('tennis_snapshot_cache')).toBe(1);
  });

  it('예전 목록이 없으면 재시도까지 하고, 다음 요청도 다시 묻는다', async () => {
    seoul = 'down';
    await timed(api.fetchTennisAvailability);
    expect(seoulCalls).toBe(3);
    expect(api.getServedDataMeta()).toMatchObject({ isStale: true, isPartial: true });
    await timed(api.fetchTennisAvailability);
    expect(seoulCalls).toBe(6);
  });

  it('새 목록이 꼭 필요한 알림 확인은 예전 목록이 있어도 재시도까지 기다린다', async () => {
    saveSnapshot();
    seoul = 'down';
    await timed(api.fetchTennisAvailability);
    await vi.advanceTimersByTimeAsync(10_000);
    seoul = 'up';
    await timed(() => api.fetchTennisAvailability(5 * MINUTE, { previous: new Map(), watch: () => new Set() }));
    expect(api.getServedDataMeta().isStale).toBe(false);
  });

  describe('기다리는 방문자가 없는 작업은 예전 목록 대신 재시도까지 기다린다', () => {
    it.each([
      ['기록 작업', () => api.fetchTennisDataWithStatuses({ waitForNewest: true })],
      ['저장되는 페이지', () => api.fetchCourtsForSavedPage()],
    ])('%s', async (_, load: () => Promise<unknown>) => {
      saveSnapshot();
      seoul = 'down';
      setTimeout(() => { seoul = 'up'; }, 500); // 첫 시도만 실패한다
      await timed(load);
      expect(seoulCalls).toBe(2);
      expect(api.getServedDataMeta().isStale).toBe(false);

      // 30분 안의 목록은 그대로 쓴다.
      await vi.advanceTimersByTimeAsync(20 * MINUTE);
      await timed(load);
      expect(seoulCalls).toBe(2);
    });

    it('장애가 있고 한참 뒤 서울시가 늦게 답해도 새 목록을 받는다', async () => {
      saveSnapshot();
      seoul = 'down';
      await timed(api.fetchTennisDataWithStatuses);
      await vi.advanceTimersByTimeAsync(180 * MINUTE);
      seoul = 'slow';
      await timed(() => api.fetchTennisDataWithStatuses({ waitForNewest: true }));
      expect(api.getServedDataMeta().isStale).toBe(false);
    });

    it('빌드도 첫 실패 뒤 다시 물어 새 목록을 쓴다', async () => {
      vi.stubEnv('NEXT_PHASE', 'phase-production-build');
      saveSnapshot();
      seoul = 'down';
      setTimeout(() => { seoul = 'up'; }, 500);
      await timed(api.fetchCourtsForSavedPage);
      expect(api.getServedDataMeta().isStale).toBe(false);
    });

    it('끝내 실패하면 예전 목록과 그 시각을 쓴다', async () => {
      saveSnapshot();
      seoul = 'down';
      const { value } = await timed(api.fetchCourtsForSavedPage);
      expect(seoulCalls).toBe(3);
      expect(value.updatedAt).toBe(SAVED_AT);
      expect(ids(value.courts)).toBe(12);
    });
  });

  it('일부만 온 목록으로는 페이지를 저장하지 않고, DB의 온전한 목록도 덮지 않는다', async () => {
    seoul = 'partial';
    let error: unknown;
    await timed(() => api.fetchCourtsForSavedPage().catch((e) => { error = e; }));
    expect(String(error)).toContain('incomplete');
    expect(db.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(false);
  });
});

describe('DB가 답하지 않을 때', () => {
  it('받은 목록을 몇 초 안에 돌려주고, 그 뒤에는 더 기다리지 않는다', async () => {
    isDbStalled = true;
    const first = await timed(api.fetchTennisDataWithStatuses);
    expect(ids(first.value)).toBe(12);
    expect(first.ms).toBeLessThan(6_500); // 상태 되살리기와 외부 시설 상태, 3초씩
    expect((await timed(api.fetchTennisDataWithStatuses)).ms).toBeLessThan(3_500);
  });

  it('서울시까지 답하지 않으면 메모리의 목록을 쓴다', async () => {
    await timed(api.fetchTennisAvailability);
    await vi.advanceTimersByTimeAsync(31 * MINUTE);
    isDbStalled = true;
    seoul = 'down';
    const { ms, value } = await timed(api.fetchTennisAvailability);
    expect(ms).toBeLessThan(3_500);
    expect(ids(value)).toBe(12);
  });
});

describe('다시 시작된 뒤', () => {
  const statusOfS0 = (courts: { SVCID: string; SVCSTATNM: string }[]) => courts.find((c) => c.SVCID === 'S0')?.SVCSTATNM;
  const savedFull = () => { statusRows = [{ svc_id: 'S0', status: '예약마감', updated_at: '2027-01-01T13:52:00Z' }]; };

  it('첫 확인 전까지 지난 확인 때 저장한 상태를 쓰고, DB는 한 번만 읽는다', async () => {
    savedFull();
    const [a, b] = await Promise.all([timed(api.fetchTennisAvailability), timed(api.fetchTennisAvailability)]);
    expect([statusOfS0(a.value), statusOfS0(b.value)]).toEqual(['예약마감', '예약마감']);
    await timed(api.fetchTennisAvailability);
    expect(reads('svc_id=like.S')).toBe(1);
    const url = new URL(String(db.mock.calls.find(([u]) => String(u).includes('svc_id=like.S'))![0]));
    expect(url.searchParams.get('updated_at')).toBe('gte.2027-01-01T12:00:00.000Z');
  });

  it('DB를 읽지 못하면 자료를 따르고 다시 읽지 않는다', async () => {
    isDbStalled = true;
    expect(statusOfS0((await timed(api.fetchTennisAvailability)).value)).toBe('접수중');
    isDbStalled = false;
    savedFull();
    expect(statusOfS0((await timed(api.fetchTennisAvailability)).value)).toBe('접수중');
    expect(reads('svc_id=like.S')).toBe(1);
  });
});
