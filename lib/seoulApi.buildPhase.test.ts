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
const body = JSON.stringify({
  ListPublicReservationSport: { list_total_count: 12, RESULT: { CODE: 'INFO-000', MESSAGE: '' }, row },
});
vi.mock('node:http', () => ({
  default: {
    get: (_url: string, _opts: unknown, cb: (res: unknown) => void) => {
      const res = Object.assign(new EventEmitter(), { statusCode: 200, resume: () => {} });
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

  it('never writes to the production DB from `next build` workers', async () => {
    vi.stubEnv('NEXT_PHASE', 'phase-production-build');
    await (await import('./seoulApi')).fetchTennisAvailability();
    expect(upsert).not.toHaveBeenCalled();
  });
});
