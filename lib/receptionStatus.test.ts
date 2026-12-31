// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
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

it('공식 페이지에서 확인한 상태를 쓰고, 시작 시각이 지난 안내중만 확인한다', async () => {
  const fetchMock = vi.fn(async (url: string) => new Response(page(url.endsWith('S1') ? '예약마감' : '예약 일시정지')));
  vi.stubGlobal('fetch', fetchMock);
  await confirmOpenedCourts([opened('S1'), opened('S2'), row('S3', '접수중', '2026-12-01 09:00:00.0', '2027-01-13 09:01:00.0'), row('S4', '안내중', '2027-01-02 09:00:00.0', '2027-01-13 09:01:00.0')], new Map());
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

it('이미 접수중이던 코트와 외부 행은 확인하지 않는다', async () => {
  const fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
  await confirmOpenedCourts([reopened(), reopened('XML-1'), reopened('INDEP_1')], new Map([['S1', '접수중'], ['XML-1', '예약마감'], ['INDEP_1', '예약마감']]));
  expect(fetchMock).not.toHaveBeenCalled();
});

it('서버가 다시 시작된 뒤 페이지를 읽지 못하면 이전 상태를 지키고, 한 시간 넘게 못 읽으면 자료를 따른다', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('timeout'); }));
  for (const court of [opened(), reopened()]) {
    await confirmOpenedCourts([court], FULL);
    expect(statusOf(court)).toBe('예약마감');
  }
  await confirmOpenedCourts([opened()], new Map([['S1', '안내중']]));
  vi.setSystemTime(Date.now() + 61 * 60_000);
  await confirmOpenedCourts([reopened()], FULL);
  expect(statusOf(reopened())).toBe('접수중');
});
