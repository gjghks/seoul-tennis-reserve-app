import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EventEmitter } from 'node:events';

let statusQuery: Promise<unknown> | null = null;
let statusSince = '';
let savedSnapshot: { snapshot: unknown[]; updated_at: string } | null = null;
let snapshotReads = 0;
const upsert = vi.fn(async () => ({ error: null }));
vi.mock('@supabase/supabase-js', () => {
  const query: Record<string, unknown> = { upsert, then: (ok: (v: unknown) => unknown) => ok({ data: [], error: null }) };
  for (const m of ['select', 'eq', 'in']) query[m] = () => query;
  query.maybeSingle = async () => { snapshotReads++; return { data: savedSnapshot, error: null }; };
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
let requests = 0;
vi.mock('node:http', () => ({
  default: {
    get: (url: string, _opts: unknown, cb: (res: unknown) => void) => {
      requests++;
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

  it('fits statuses to the reception period, checks the official page only on request, and stores the feed as received', async () => {
    vi.useFakeTimers({ now: new Date('2026-12-31T12:00:00+09:00'), toFake: ['Date'] });
    const page = vi.fn(async () => new Response('<b class="common-badge common-badge--closed common-badge--md">예약마감</b>'));
    vi.stubGlobal('fetch', page);
    const extra = { MINCLASSNM: '테니스장', SVCNM: '테니스', AREANM: '중구', RCPTBGNDT: '2026-12-31 09:00:00.0' };
    row.push({ ...extra, SVCID: 'S-ended', SVCSTATNM: '접수중', RCPTENDDT: '2026-12-31 10:31:00.0' } as never, { ...extra, SVCID: 'S-opened', SVCSTATNM: '안내중', RCPTENDDT: '2027-01-13 09:01:00.0' } as never);
    body = respond(14);
    try {
      const { fetchTennisAvailability, getCachedTennisData } = await import('./seoulApi');
      const statuses = (courts: { SVCID: string; SVCSTATNM: string }[]) => ['S-ended', 'S-opened'].map((id) => courts.find((c) => c.SVCID === id)?.SVCSTATNM);
      expect(statuses(await fetchTennisAvailability())).toEqual(['접수종료', '접수중']);
      expect(page).not.toHaveBeenCalled();
      expect(statuses(await fetchTennisAvailability(undefined, { previous: new Map(), watch: () => new Set() }))).toEqual(['접수종료', '예약마감']);
      expect(page).toHaveBeenCalledTimes(1);
      expect(statuses(getCachedTennisData()!.data)).toEqual(['접수종료', '예약마감']);
      expect(statuses((upsert.mock.calls as unknown as [{ snapshot: never[] }][])[0][0].snapshot)).toEqual(['접수중', '안내중']);
    } finally {
      row.splice(12);
      vi.unstubAllGlobals();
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
      expect(getCachedTennisData()).toEqual(complete);
      // 일부만 받은 목록으로는 공식 페이지를 확인하지 않는다.
      const page = vi.fn();
      vi.stubGlobal('fetch', page);
      row.push({ SVCID: 'S-opened', MINCLASSNM: '테니스장', SVCNM: '테니스', AREANM: '중구', SVCSTATNM: '안내중', RCPTBGNDT: '2020-01-01 09:00:00.0', RCPTENDDT: '2099-01-01 09:00:00.0' } as never);
      body = respond(1500);
      row.splice(12);
      await fetchTennisAvailability(5 * 60_000, { previous: new Map(), watch: () => new Set() });
      expect(page).not.toHaveBeenCalled();
      vi.unstubAllGlobals();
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

describe('배포 빌드', () => {
  const saved = { snapshot: [...row, { ...row[0], SVCID: 'S-only-saved' }], updated_at: '2026-12-31T00:00:00.000Z' };
  const ids = (courts: { SVCID: string }[]) => courts.map((c) => c.SVCID).filter((id) => !id.startsWith('INDEP_'));
  beforeEach(() => {
    vi.resetModules();
    upsert.mockClear();
    snapshotReads = requests = 0;
    savedSnapshot = saved;
    body = respond(1500);
    pageError = true;
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('NEXT_PHASE', 'phase-production-build');
    vi.stubEnv('SEOUL_OPEN_DATA_KEY', 'k');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://x.supabase.co');
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'k');
  });
  afterEach(() => { savedSnapshot = null; vi.unstubAllEnvs(); });

  it('일부가 빠진 목록이 오면 저장해 둔 온전한 목록과 그 시각을 쓴다', async () => {
    const { fetchCourtsForSavedPage, getServedDataMeta } = await import('./seoulApi');
    const { courts, updatedAt } = await fetchCourtsForSavedPage();
    expect(ids(courts)).toContain('S-only-saved');
    expect(courts.some((c) => c.SVCID.startsWith('INDEP_'))).toBe(true);
    expect(updatedAt).toBe(saved.updated_at);
    expect(getServedDataMeta()).toMatchObject({ isPartial: false, isStale: true });
    expect(upsert).not.toHaveBeenCalled();
  });

  it('코트가 거의 없는 응답도 불완전한 목록으로 본다', async () => {
    body = JSON.stringify({ ListPublicReservationSport: { list_total_count: 1, RESULT: { CODE: 'INFO-000', MESSAGE: '' }, row: [row[0]] } });
    const { fetchCourtsForSavedPage } = await import('./seoulApi');
    expect(ids((await fetchCourtsForSavedPage()).courts)).toContain('S-only-saved');
  });

  it('여러 화면을 만들어도 서울시와 DB에는 한 번만 묻는다', async () => {
    const { fetchCourtsForSavedPage } = await import('./seoulApi');
    const first = await Promise.all([fetchCourtsForSavedPage(), fetchCourtsForSavedPage()]);
    const later = await fetchCourtsForSavedPage();
    expect([...first, later].map((p) => p.updatedAt)).toEqual(Array(3).fill(saved.updated_at));
    expect(requests).toBe(2); // 목록 두 쪽
    expect(snapshotReads).toBe(1);
  });

  it('저장해 둔 목록이 없으면 받은 만큼 쓴다', async () => {
    savedSnapshot = null;
    const { fetchCourtsForSavedPage, getServedDataMeta } = await import('./seoulApi');
    expect(ids((await fetchCourtsForSavedPage()).courts)).toHaveLength(12);
    expect(getServedDataMeta().isPartial).toBe(true);
  });

  it('온전한 목록이 오면 그 목록을 쓴다', async () => {
    body = respond(12);
    pageError = false;
    const { fetchCourtsForSavedPage } = await import('./seoulApi');
    expect(ids((await fetchCourtsForSavedPage()).courts)).not.toContain('S-only-saved');
    expect(snapshotReads).toBe(0);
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
