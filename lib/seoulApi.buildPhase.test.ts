import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EventEmitter } from 'node:events';

const upsert = vi.fn(async () => ({ error: null }));
vi.mock('@supabase/supabase-js', () => {
  const query: Record<string, unknown> = { upsert, then: (ok: (v: unknown) => unknown) => ok({ data: [], error: null }) };
  for (const m of ['select', 'eq', 'in', 'maybeSingle']) query[m] = () => query;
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
