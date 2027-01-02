// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { confirmOpenedCourts, resolveStatuses } from './receptionStatus';
import type { SeoulService } from './seoulApi';

const row = (SVCID: string, SVCSTATNM: string, RCPTBGNDT: string, RCPTENDDT: string) =>
  ({ SVCID, SVCSTATNM, RCPTBGNDT, RCPTENDDT }) as SeoulService;
const statusOf = (court: SeoulService) => resolveStatuses([court])[0].SVCSTATNM;
const page = (status: string) => `<script>statusEnd: '접수종료'</script>
  <span class="common-badge common-badge--open common-badge--md"
  > ${status} </span><h3>코트</h3>`;
const opened = (id = 'S1') => row(id, '안내중', '2026-12-31 09:00:00.0', '2027-01-13 09:01:00.0');

beforeEach(() => { vi.useFakeTimers({ now: new Date('2026-12-31T09:05:00+09:00'), toFake: ['Date'] }); });
afterEach(async () => { await confirmOpenedCourts([], new Map()); vi.useRealTimers(); vi.unstubAllGlobals(); });

it.each([
  ['S1', '접수중', '2026-12-31 09:05:00.0', '접수종료'],
  ['S1', '예약마감', '2026-12-31 09:00:00.0', '접수종료'],
  ['S1', '접수중', '2026-12-31 09:06:00.0', '접수중'],
  ['S1', '접수중', '2026-12-31 00:00:00.0', '접수종료'],
  ['XML-son12', '접수중', '2026-12-31 00:00:00.0', '접수중'], // 외부 연계 행은 날짜만 온다
  ['XML-son12', '접수중', '2026-12-30 00:00:00.0', '접수종료'],
  ['S1', '예약일시중지', '2026-12-30 18:00:00.0', '예약일시중지'],
  ['INDEP_1', '접수중', '', '접수중'],
  ['S1', '접수중', '미정', '접수중'],
])('마감 시각: %s %s %s → %s', (id, status, end, expected) => {
  expect(statusOf(row(id, status, '2026-12-01 09:00:00.0', end))).toBe(expected);
});

it('바뀐 행이 없으면 받은 목록을 그대로 돌려주고, 바꿀 때도 원본은 건드리지 않는다', () => {
  const same = [row('S1', '접수중', '', '')];
  expect(resolveStatuses(same)).toBe(same);
  const ended = row('S1', '접수중', '', '2026-12-30 18:00:00.0');
  resolveStatuses([ended]);
  expect(ended.SVCSTATNM).toBe('접수중');
});

it('접수 시작 시각이 지난 안내중은 접수중으로 본다', () => {
  expect(statusOf(opened())).toBe('접수중');
  expect(statusOf(row('S1', '안내중', '2026-12-31 09:06:00.0', '2027-01-13 09:01:00.0'))).toBe('안내중');
});

it('공식 페이지에서 확인한 상태를 쓰고, 아직 시작하지 않은 코트는 확인하지 않는다', async () => {
  const fetchMock = vi.fn(async (url: string) => new Response(page(url.endsWith('S1') ? '예약마감' : '예약 일시정지')));
  vi.stubGlobal('fetch', fetchMock);
  await confirmOpenedCourts([opened('S1'), opened('S2'), row('S4', '안내중', '2027-01-02 09:00:00.0', '2027-01-13 09:01:00.0')], new Map());
  expect(fetchMock).toHaveBeenCalledTimes(2);
  expect(statusOf(opened('S1'))).toBe('예약마감');
  expect(statusOf(opened('S2'))).toBe('예약일시중지');
  // 서울시 자료가 뒤늦게 접수중으로 바뀌어도 다음 확인까지는 페이지에서 본 상태를 쓴다.
  expect(statusOf(row('S1', '접수중', '2026-12-31 09:00:00.0', '2027-01-13 09:01:00.0'))).toBe('예약마감');
});

it('페이지를 읽지 못하면 마지막으로 확인한 상태를 지킨다', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(page('예약마감'))));
  await confirmOpenedCourts([opened()], new Map());
  for (const broken of [async () => { throw new Error('timeout'); }, async () => new Response('점검 중', { status: 503 }), async () => new Response(page('알 수 없음'))]) {
    vi.stubGlobal('fetch', vi.fn(broken));
    await confirmOpenedCourts([opened()], new Map());
    expect(statusOf(opened())).toBe('예약마감');
  }
});

it('연속으로 실패하면 나머지 페이지는 요청하지 않는다', async () => {
  const fetchMock = vi.fn(async () => { throw new Error('timeout'); });
  vi.stubGlobal('fetch', fetchMock);
  await confirmOpenedCourts(Array.from({ length: 30 }, (_, i) => opened(`S${i}`)), new Map());
  expect(fetchMock.mock.calls.length).toBeLessThanOrEqual(4);
});

const reopened = (id = 'S1') => row(id, '접수중', '2026-12-01 09:00:00.0', '2027-01-13 09:01:00.0');
const FULL = new Map([['S1', '예약마감']]);

it('자료가 새로 접수중이라고 해도 공식 페이지가 마감이면 마감으로 두고, 실제로 열리면 접수중으로 바꾼다', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(page('예약마감'))));
  await confirmOpenedCourts([reopened()], FULL);
  expect(statusOf(reopened())).toBe('예약마감');
  vi.stubGlobal('fetch', vi.fn(async () => new Response(page('접수중'))));
  await confirmOpenedCourts([reopened()], FULL);
  expect(statusOf(reopened())).toBe('접수중');
});

it('접수가 끝난 코트와 외부 행은 확인하지 않는다', async () => {
  const fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
  await confirmOpenedCourts([{ ...reopened(), SVCSTATNM: '접수종료' }, reopened('XML-1'), reopened('INDEP_1')], new Map([['S1', '접수중'], ['XML-1', '예약마감'], ['INDEP_1', '예약마감']]));
  expect(fetchMock).not.toHaveBeenCalled();
});

it('서버가 다시 시작된 뒤 페이지를 읽지 못하면 이전 상태를 지킨다. 자료가 한 번 갱신될 만큼 오래 못 읽으면 자료가 접수중인 코트만 자료를 따른다', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('timeout'); }));
  const courts = [reopened('S1'), opened('S2')];
  const full = new Map([['S1', '예약마감'], ['S2', '예약마감']]);
  for (let run = 0; run < 10; run++) await confirmOpenedCourts(courts, full);
  expect(resolveStatuses(courts).map((c) => c.SVCSTATNM)).toEqual(['예약마감', '예약마감']);
  vi.setSystemTime(Date.now() + 15 * 60 * 60_000);
  await confirmOpenedCourts(courts, full);
  expect(resolveStatuses(courts).map((c) => c.SVCSTATNM)).toEqual(['접수중', '예약마감']);
});

it('시간 안에 다 읽지 못하면 남은 코트는 열렸다고 하지 않고 다음 실행에서 먼저 읽는다', async () => {
  const seen: string[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    seen.push(url.split('=')[1]);
    vi.setSystemTime(Date.now() + 4_000);
    return new Response(page('예약마감'));
  }));
  const courts = Array.from({ length: 20 }, (_, i) => opened(`S${i}`));
  await confirmOpenedCourts(courts, new Map());
  const first = seen.splice(0);
  expect(first.length).toBeLessThan(20);
  expect(resolveStatuses(courts).some((c) => c.SVCSTATNM === '접수중')).toBe(false);
  await confirmOpenedCourts(courts, new Map());
  expect(seen.slice(0, 20 - first.length).some((id) => first.includes(id))).toBe(false);
});

const full = (id: string) => ({ ...reopened(id), SVCSTATNM: '예약마감' });

it('회원이 기다리는 코트를 매번 먼저 읽고, 나머지는 한 번에 36곳씩 돌아가며 읽는다', async () => {
  const seen: string[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string) => { seen.push(url.split('=')[1]); return new Response(page('접수중')); }));
  const courts = Array.from({ length: 80 }, (_, i) => full(`S${i}`));
  const previous = new Map(courts.map((c) => [c.SVCID, '예약마감']));
  const runs = [];
  for (let run = 0; run < 3; run++) {
    await confirmOpenedCourts(courts, previous, new Set(['S79']));
    runs.push(seen.splice(0));
    vi.setSystemTime(Date.now() + 10 * 60_000);
  }
  expect(runs.map((ids) => [ids[0], ids.length])).toEqual([['S79', 37], ['S79', 37], ['S79', 37]]);
  expect(new Set(runs.flat()).size).toBe(80);
  expect(resolveStatuses(courts).every((c) => c.SVCSTATNM === '접수중')).toBe(true);
});

const HOUR = 60 * 60_000;
const many = (count: number, make: (id: string) => SeoulService) => Array.from({ length: count }, (_, i) => make(`S${i}`));
const as = (courts: SeoulService[], status: string) => new Map(courts.map((c) => [c.SVCID, status]));
const serve = (status: string, broken: RegExp = /^$/) => {
  const fetchMock = vi.fn(async (url: string) => (broken.test(url.split('=')[1]) ? failing() : new Response(page(status))));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
};

it('자료가 바뀐 코트를 먼저 읽고, 읽을 때까지 이전 상태를 지킨다', async () => {
  serve('접수중');
  const before = many(80, full);
  await confirmOpenedCourts(before, as(before, '접수중'));
  const fetchMock = serve('접수중');
  const after = before.map((c) => (c.SVCID === 'S2' ? reopened('S2') : c));
  await confirmOpenedCourts(after, as(after, '접수중'));
  expect(fetchMock.mock.calls[0][0]).toMatch(/=S2$/);
  vi.stubGlobal('fetch', vi.fn(failing));
  await confirmOpenedCourts(before, as(before, '접수중'));
  expect(statusOf(full('S2'))).toBe('접수중');
});

it('사이트를 오래 읽지 못하면 예전에 읽은 상태를 버리고 자료를 따른다', async () => {
  serve('접수중');
  const courts = many(20, full);
  await confirmOpenedCourts(courts, as(courts, '접수중'));
  vi.stubGlobal('fetch', vi.fn(failing));
  for (let run = 0; run < 10; run++) await confirmOpenedCourts(courts, as(courts, '접수중'));
  expect(resolveStatuses(courts).every((c) => c.SVCSTATNM === '접수중')).toBe(true);
  vi.setSystemTime(Date.now() + 15 * HOUR);
  await confirmOpenedCourts(courts, as(courts, '접수중'));
  expect(resolveStatuses(courts).every((c) => c.SVCSTATNM === '예약마감')).toBe(true);
});

it('다시 시작된 뒤 읽지 않은 코트도 자료가 바뀌면 바로 확인한다', async () => {
  const before = many(60, reopened);
  serve('접수중');
  await confirmOpenedCourts(before, as(before, '접수중'));
  serve('예약마감');
  const after = many(60, full);
  await confirmOpenedCourts(after, as(before, '접수중'));
  expect(resolveStatuses(after).every((c) => c.SVCSTATNM === '예약마감')).toBe(true);
});

it('제 페이지만 늘 실패하는 코트는 몇 번 뒤 자료를 따르고, 다른 코트의 확인을 막지 않는다', async () => {
  const courts = many(60, reopened);
  const fetchMock = serve('접수중', /^S[0-3]$/);
  let previous = as(courts, '예약마감');
  const watched = new Set(['S0', 'S1', 'S2', 'S3']);
  await confirmOpenedCourts(many(60, full), previous, watched); // 자료도 마감이던 때
  for (let run = 0; run < 12; run++) {
    await confirmOpenedCourts(courts, previous, watched);
    previous = new Map(resolveStatuses(courts).map((c) => [c.SVCID, c.SVCSTATNM]));
    if (run === 0) expect(previous.get('S0')).toBe('예약마감');
    vi.setSystemTime(Date.now() + 10 * 60_000);
  }
  expect([...previous.values()].every((status) => status === '접수중')).toBe(true);
  expect(new Set(fetchMock.mock.calls.map(([url]) => url)).size).toBe(60);
});

it('자료는 접수중인데 마감으로 확인한 코트가 늘어도 한 번에 읽는 양은 늘지 않는다', async () => {
  const courts = many(100, reopened);
  serve('예약마감');
  let previous = as(courts, '접수중');
  for (let run = 0; run < 6; run++) {
    const fetchMock = serve('예약마감');
    await confirmOpenedCourts(courts, previous);
    expect(fetchMock).toHaveBeenCalledTimes(36);
    previous = new Map(resolveStatuses(courts).map((c) => [c.SVCID, c.SVCSTATNM]));
    vi.setSystemTime(Date.now() + 10 * 60_000);
  }
  expect(new Set(previous.values())).toEqual(new Set(['예약마감']));
});

it('다시 시작된 뒤 차례가 오지 않은 코트는 이전에 확인한 상태를 지킨다', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(page('접수중'))));
  const courts = Array.from({ length: 60 }, (_, i) => full(`S${i}`));
  await confirmOpenedCourts(courts, new Map(courts.map((c) => [c.SVCID, '접수중'])));
  expect(resolveStatuses(courts).every((c) => c.SVCSTATNM === '접수중')).toBe(true);
});

const failing = async () => { throw new Error('timeout'); };

it('기다리는 코트는 페이지를 못 읽어도 마지막 상태를 지키고, 오래 못 읽으면 그 뒤에 바뀐 자료만 따른다', async () => {
  for (const [feed, seen, changed] of [['접수중', '예약마감', '예약마감'], ['예약마감', '접수중', '접수중']]) {
    const waiting = (status: string) => ({ ...reopened(), SVCSTATNM: status });
    const check = (status: string) => confirmOpenedCourts([waiting(status)], new Map([['S1', seen]]), new Set(['S1']));
    vi.stubGlobal('fetch', vi.fn(async () => new Response(page(seen))));
    await check(feed);
    vi.stubGlobal('fetch', vi.fn(failing));
    for (let run = 0; run < 10; run++) await check(feed);
    expect(statusOf(waiting(feed))).toBe(seen);
    await check(changed);
    expect(statusOf(waiting(changed))).toBe(changed);
    await confirmOpenedCourts([], new Map());
  }
});

it('다시 시작된 직후 한 번 못 읽어도 열려 있던 코트를 마감으로 되돌리지 않는다', async () => {
  vi.stubGlobal('fetch', vi.fn(failing));
  const full = { ...reopened(), SVCSTATNM: '예약마감' };
  await confirmOpenedCourts([full], new Map([['S1', '접수중']]), new Set(['S1']));
  expect(statusOf(full)).toBe('접수중');
  for (let run = 0; run < 10; run++) await confirmOpenedCourts([full], new Map([['S1', '접수중']]), new Set(['S1']));
  expect(statusOf(full)).toBe('접수중');
  vi.setSystemTime(Date.now() + 15 * 60 * 60_000);
  await confirmOpenedCourts([full], new Map([['S1', '접수중']]), new Set(['S1']));
  expect(statusOf(full)).toBe('예약마감');
});

it('늘 실패하는 페이지가 다른 코트의 확인을 막지 않는다', async () => {
  vi.stubGlobal('fetch', vi.fn(async (url: string) => (/S[1-4]$/.test(url) ? failing() : new Response(page('예약마감')))));
  const courts = Array.from({ length: 6 }, (_, i) => opened(`S${i + 1}`));
  await confirmOpenedCourts(courts, new Map());
  vi.setSystemTime(Date.now() + 10 * 60_000);
  await confirmOpenedCourts(courts, new Map());
  expect(statusOf(opened('S6'))).toBe('예약마감');
});

describe('다시 시작된 뒤 되살린 상태', () => {
  const savedRow = (status: string, minutesAgo = 10) => ({ svc_id: 'S1', status, updated_at: new Date(Date.now() - minutesAgo * 60_000).toISOString() });
  let fresh: typeof import('./receptionStatus');
  const shown = (court: SeoulService) => fresh.resolveStatuses([court])[0].SVCSTATNM;
  beforeEach(async () => {
    vi.resetModules();
    delete (globalThis as { __officialStatuses?: unknown }).__officialStatuses;
    fresh = await import('./receptionStatus');
  });

  it('자료가 그대로일 때만, 저장한 지 8시간이 될 때까지만 쓴다', async () => {
    await fresh.restoreStatuses([reopened()], async () => [savedRow('예약마감')]);
    expect(shown(reopened())).toBe('예약마감');
    expect(shown({ ...reopened(), SVCSTATNM: '안내중' })).toBe('접수중');
    vi.setSystemTime(Date.now() + 8 * HOUR);
    expect(shown(reopened())).toBe('접수중');
  });

  it('접수 전에 저장한 안내중은 쓰지 않는다', async () => {
    await fresh.restoreStatuses([opened()], async () => [savedRow('안내중')]);
    expect(shown(opened())).toBe('접수중');
  });

  it('이미 확인한 상태가 있으면 DB를 읽지 않고, 읽는 사이에 확인했어도 덮지 않는다', async () => {
    let answer = (_: ReturnType<typeof savedRow>[]) => {};
    const late = fresh.restoreStatuses([reopened()], () => new Promise((resolve) => { answer = resolve; }));
    serve('접수중');
    await fresh.confirmOpenedCourts([reopened()], new Map([['S1', '예약마감']]));
    answer([savedRow('예약마감')]);
    await late;
    expect(shown(reopened())).toBe('접수중');
    const read = vi.fn(async () => [savedRow('예약마감')]);
    await fresh.restoreStatuses([reopened()], read);
    expect(read).not.toHaveBeenCalled();
  });
});
