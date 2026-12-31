import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EventEmitter } from 'node:events';

let statusQuery: Promise<unknown> | null = null;
let statusSince = '';
const upsert = vi.fn(async () => ({ error: null }));
vi.mock('@supabase/supabase-js', () => {
  const query: Record<string, unknown> = { upsert, then: (ok: (v: unknown) => unknown) => ok({ data: [], error: null }) };
  for (const m of ['select', 'eq', 'in', 'maybeSingle']) query[m] = () => query;
  // court_status_cache 조회만 .like()를 쓴다.
  query.like = () => ({ gte: (_column: string, since: string) => { statusSince = since; return statusQuery ?? Promise.resolve({ data: [], error: null }); } });
  return { createClient: () => ({ from: () => query }) };
});

const row = Array.from({ length: 12 }, (_, i) => ({
  SVCID: `S${i}`, MINCLASSNM: '테니스장', SVCNM: `강남 테니스장 ${i}`, AREANM: '강남구',
}));
let body = '';
const respond = (total: number) => JSON.stringify({
  ListPublicReservationSport: { list_total_count: total, RESULT: { CODE: 'INFO-000', MESSAGE: '' }, row },
});
let pageError = false;
vi.mock('node:http', () => ({
  default: {
    get: (url: string, _opts: unknown, cb: (res: unknown) => void) => {
      const res = Object.assign(new EventEmitter(), { statusCode: pageError && !url.includes('/1/1000/') ? 500 : 200, resume: () => {} });
      queueMicrotask(() => {
        cb(res);
        res.emit('data', Buffer.from(body));
        res.emit('end');
      });
      return Object.assign(new EventEmitter(), { destroy: () => {} });
    },
  },
}));

describe('durable snapshot writes', () => {
  beforeEach(() => {
    vi.resetModules();
    upsert.mockClear();
    body = respond(12);
    pageError = false;
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('SEOUL_OPEN_DATA_KEY', 'k');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://x.supabase.co');
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'k');
  });
  afterEach(() => vi.unstubAllEnvs());

  it('persists at runtime', async () => {
    await (await import('./seoulApi')).fetchTennisAvailability();
    expect(upsert).toHaveBeenCalledTimes(1);
  });

  it('fetches again for a caller that needs newer data, without rewriting the snapshot each time', async () => {
    vi.useFakeTimers({ now: Date.now(), toFake: ['Date'] });
    try {
      const { fetchTennisAvailability, getCachedTennisData } = await import('./seoulApi');
      await fetchTennisAvailability();
      const first = getCachedTennisData()!.timestamp;
      vi.setSystemTime(Date.now() + 10 * 60_000);
      await fetchTennisAvailability();
      expect(getCachedTennisData()!.timestamp).toBe(first);
      await fetchTennisAvailability(5 * 60_000);
      expect(getCachedTennisData()!.timestamp).toBeGreaterThan(first);
      expect(upsert).toHaveBeenCalledTimes(1);
      vi.setSystemTime(Date.now() + 31 * 60_000);
      await fetchTennisAvailability();
      expect(upsert).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps a complete list when a caller that needs newer data gets a partial one', async () => {
    vi.useFakeTimers({ now: Date.now(), toFake: ['Date'] });
    try {
      const { fetchTennisAvailability, getCachedTennisData, getServedDataMeta } = await import('./seoulApi');
      await fetchTennisAvailability();
      const complete = getCachedTennisData();
      vi.setSystemTime(Date.now() + 10 * 60_000);
      body = respond(1500);
      pageError = true;
      await fetchTennisAvailability(5 * 60_000);
      expect(getServedDataMeta().isPartial).toBe(true);
      expect(getCachedTennisData()).toBe(complete);
      await fetchTennisAvailability();
      expect(getServedDataMeta().isPartial).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('never writes to the production DB from `next build` workers', async () => {
    vi.stubEnv('NEXT_PHASE', 'phase-production-build');
    await (await import('./seoulApi')).fetchTennisAvailability();
    expect(upsert).not.toHaveBeenCalled();
  });
});

it('describes the list it returned even when another request fetches a newer one meanwhile', async () => {
  vi.useFakeTimers({ now: Date.now(), toFake: ['Date'] });
  vi.resetModules();
  body = respond(12);
  pageError = false;
  vi.stubEnv('SEOUL_OPEN_DATA_KEY', 'k');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://x.supabase.co');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'k');
  try {
    const api = await import('./seoulApi');
    await api.fetchTennisAvailability();
    const servedAt = api.getServedDataMeta().lastUpdatedAt;
    let release = (_: unknown) => {};
    statusQuery = new Promise((resolve) => { release = resolve; });
    const page = api.fetchTennisDataWithStatuses();
    vi.setSystemTime(Date.now() + 10 * 60_000);
    await api.fetchTennisAvailability(5 * 60_000);
    expect(api.getServedDataMeta().lastUpdatedAt).not.toBe(servedAt);
    release({ data: [], error: null });
    await page;
    expect(api.getServedDataMeta().lastUpdatedAt).toBe(servedAt);
  } finally {
    statusQuery = null;
    vi.useRealTimers();
    vi.unstubAllEnvs();
  }
});

it.each([
  ['낮에는 2시간 안에 수집한', '2026-12-31T06:00:00.000Z', '2026-12-31T04:00:00.000Z'],
  ['자정 직후에는 오늘 수집한', '2026-12-31T15:20:00.000Z', '2026-12-31T15:00:00.000Z'], // 1월 1일 00:20 KST
])('외부 시설은 %s 상태만 쓴다', async (_, now, since) => {
  vi.useFakeTimers({ now: new Date(now), toFake: ['Date'] });
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://x.supabase.co');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'k');
  try {
    await (await import('./seoulApi')).applyScrapedStatuses([]);
    expect(statusSince).toBe(since);
  } finally {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  }
});
