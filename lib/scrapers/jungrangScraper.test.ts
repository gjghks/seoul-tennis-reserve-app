import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { SCRAPE_TARGETS, scrapeJungrangCourt } from './jungrangScraper';

// Cells captured from tennis.jungnangimc.or.kr on 2026-12-30.
const cell = (date: string, slots: string) => `<td style=''><h6>${date}</h6><ul>${slots}<li></li></ul></td>`;
const slot = (cls: string, text: string) => `<li>1부<span class='${cls}'>${text}</span> (1/5)</li>`;
// The live page has an opening-hours table with the same class before the calendar.
const NOTICE = "<table class='tbl_scm1'><tr><td valign=top><div>운영시간</div><table><tr><th>구 분</th><td>06:00</td></tr></table></td></tr></table>";
const page = (...cells: string[]) => `${NOTICE}<table class='tbl_scm1'><tr>${cells.join('')}</tr></table>`;
const target = SCRAPE_TARGETS[0];
const serve = (html: string) => vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, text: async () => html })));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-30T01:00:00Z'));
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

it('only reads 면목: the other two sites show their slots after login only', () => {
  expect(SCRAPE_TARGETS.map((t) => t.svcId)).toEqual(['INDEP_JN003']);
});

it('is open while a slot can be booked today', async () => {
  serve(page(cell('12.30', slot('status_y', '예약가능') + slot('status_e', '예약완료'))));
  expect(await scrapeJungrangCourt(target)).toMatchObject({ status: '접수중', availableSlots: 1, totalSlots: 2 });
});

it('is closed when today shows only 예약불가 or 예약완료', async () => {
  serve(page(cell('12.30', slot('status_r', '예약불가') + slot('status_e', '예약완료')), cell('12.31', link('fn_rent_odchk1', '2026-12-31'))));
  expect(await scrapeJungrangCourt(target)).toMatchObject({ status: '예약마감', availableSlots: 0, totalSlots: 2 });
});

it('does not call a holiday a failure', async () => {
  serve(page(cell('12.30', "<li class='fc_red1'><strong>신정</strong></li>")));
  const result = await scrapeJungrangCourt(target);
  expect(result.status).toBe('외부예약');
  expect(result.failed).toBeUndefined();
});

it('reports a page without today as failed', async () => {
  serve('<html>점검 중입니다</html>');
  expect(await scrapeJungrangCourt(target)).toMatchObject({ status: '외부예약', failed: true });
});

// Captured on 2027-01-01: the play date is the second argument of the booking link.
const link = (fn: string, date: string) => `<li>1부<span class='status_y'><a href="javascript:${fn}('22', '${date}', '2027-01-11', '2027-01-17');">예약가능</a></span> (0/5)</li>`;

it('lists the days after today that still have a session to book', async () => {
  serve(page(
    cell('12.30', link('fn_wait_rent_odchk1', '2026-12-30')),
    cell('12.31', slot('status_e', '예약완료')),
    cell('01.02', slot('status_e', '예약완료') + link('fn_wait_rent_odchk1', '2027-01-02')),
    cell('01.11', link('fn_rent_odchk1', '2027-01-11') + link('fn_rent_odchk1', '2027-01-11')),
    cell('01.18', ''),
  ));
  expect((await scrapeJungrangCourt(target)).openDates).toEqual(['2027-01-02', '2027-01-11']);
});

it('has unknown open days when the page cannot be read or its links no longer carry the date', async () => {
  serve('<html>점검 중입니다</html>');
  expect((await scrapeJungrangCourt(target)).openDates).toBeNull();
  serve(page(cell('12.30', ''), cell('12.31', slot('status_y', '예약가능'))));
  expect(await scrapeJungrangCourt(target)).toMatchObject({ failed: true, openDates: null });
});
