import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { X509Certificate } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { rootCertificates } from 'node:tls';

const { mockRequest, agentOptions } = vi.hoisted(() => ({
  mockRequest: vi.fn(),
  agentOptions: [] as unknown[],
}));
vi.mock('node:https', () => ({
  default: {
    request: mockRequest,
    Agent: class {
      constructor(options: unknown) {
        agentOptions.push(options);
      }
    },
  },
}));

import {
  collectOpenDates,
  FMCS_SCRAPE_TARGETS,
  resolveTodayStatus,
  scrapeFmcsCourt,
  type FmcsMonthStateItem,
} from './fmcsScraper';

// Trimmed from live dfmc responses captured 2026-09-29
// (POST https://www.dfmc.kr:8443/course/sports/rest/facilities/place_month_state_list)
function item(date: string, state_cd: string, state_nm: string, place_cd = '3'): FmcsMonthStateItem {
  return { comcd: 'DFMC02', part_cd: '09', place_cd, date, state_cd, state_nm } as FmcsMonthStateItem;
}

const IMUN_COURT_A = [
  item('2026-09-29', '10', '마감'),
  item('2026-09-30', '10', '예약가능'),
  item('2026-10-04', '20', '예약완료'),
  item('2026-10-05', '20', '예약불가'),
  item('2026-10-06', '10', '예약가능'),
];
const IMUN_COURT_B = [
  item('2026-09-29', '10', '마감', '4'),
  item('2026-09-30', '10', '예약가능', '4'),
  item('2026-10-04', '20', '예약완료', '4'),
  item('2026-10-05', '20', '예약불가', '4'),
  item('2026-10-06', '30', '휴관일', '4'),
];

describe('FMCS_SCRAPE_TARGETS (dfmc)', () => {
  it('uses the /course/sports/rest root and live place codes for 동대문 courts', () => {
    const imun = FMCS_SCRAPE_TARGETS.find((t) => t.svcId === 'INDEP_DD002');
    const jungnangcheon = FMCS_SCRAPE_TARGETS.find((t) => t.svcId === 'INDEP_DD003');

    expect(imun).toMatchObject({ restPath: '/course/sports/rest', companyCode: 'DFMC02', partCode: '09', placeCodes: ['3', '4'] });
    expect(jungnangcheon).toMatchObject({ restPath: '/course/sports/rest', companyCode: 'DFMC09', partCode: '03', placeCodes: ['2', '3'] });
  });
});

describe('FMCS_SCRAPE_TARGETS (efmc)', () => {
  it('uses the centre codes that replaced EFMC/EFMC04/EFMC06, for every court', () => {
    const codes = FMCS_SCRAPE_TARGETS.filter((t) => t.district === '은평구').map((t) => [t.svcId, t.companyCode, t.partCode, t.placeCodes]);
    expect(codes).toEqual([
      ['INDEP_EP001', 'EFMC01', '15', ['3', '4', '5']],
      ['INDEP_EP002', 'EFMC01', '19', ['9', '10']],
      ['INDEP_EP003', 'EFMC01', '23', ['12', '13', '14']],
    ]);
  });
});

describe('resolveTodayStatus', () => {
  it('counts each court that is 예약가능 today', () => {
    expect(resolveTodayStatus([IMUN_COURT_A, IMUN_COURT_B], '2026-09-30')).toEqual({
      status: '접수중',
      availableSlots: 2,
      totalSlots: 2,
    });
  });

  it('treats state_cd 10 with state_nm 마감 (same-day cutoff) as closed', () => {
    expect(resolveTodayStatus([IMUN_COURT_A, IMUN_COURT_B], '2026-09-29')).toEqual({
      status: '예약마감',
      availableSlots: 0,
      totalSlots: 2,
    });
  });

  it('maps 예약완료 to 예약마감, but 예약불가 (no rental that day, or not on sale) to 외부예약', () => {
    expect(resolveTodayStatus([IMUN_COURT_A, IMUN_COURT_B], '2026-10-04')?.status).toBe('예약마감');
    expect(resolveTodayStatus([IMUN_COURT_A, IMUN_COURT_B], '2026-10-05')?.status).toBe('외부예약');
  });

  it('does not call a holiday (state_cd 10 공휴일) available', () => {
    expect(resolveTodayStatus([[item('2027-01-01', '10', '공휴일')]], '2027-01-01')?.status).toBe('외부예약');
  });

  it('is 접수중 when at least one court is open even if another is 휴관일', () => {
    expect(resolveTodayStatus([IMUN_COURT_A, IMUN_COURT_B], '2026-10-06')).toEqual({
      status: '접수중',
      availableSlots: 1,
      totalSlots: 2,
    });
  });

  it('does not treat state_cd 20 예약예정 (not open yet) as 예약마감', () => {
    expect(resolveTodayStatus([[item('2026-10-07', '20', '예약예정')]], '2026-10-07')?.status).toBe('외부예약');
    expect(
      resolveTodayStatus([[item('2026-10-07', '20', '예약예정')], [item('2026-10-07', '20', '예약완료', '4')]], '2026-10-07')?.status,
    ).toBe('예약마감');
  });

  it('falls back to 외부예약 when every court is 휴관일 (state_cd 30)', () => {
    expect(resolveTodayStatus([[item('2026-10-06', '30', '휴관일')]], '2026-10-06')?.status).toBe('외부예약');
  });

  it('returns null when today is missing from every court', () => {
    expect(resolveTodayStatus([IMUN_COURT_A, IMUN_COURT_B], '2026-12-25')).toBeNull();
  });
});

describe('collectOpenDates', () => {
  it('keeps future days on which any court is exactly 예약가능, sorted and without repeats', () => {
    const a = [item('2027-01-31', '10', '예약가능'), item('2027-01-05', '10', '예약가능'), item('2027-01-04', '20', '예약완료')];
    const b = [item('2027-01-05', '10', '예약가능'), item('2027-01-04', '10', '예약가능'), item('2027-02-02', '10', '예약가능')];
    expect(collectOpenDates([{ states: a }, { states: b }], '2027-01-01')).toEqual(['2027-01-04', '2027-01-05', '2027-01-31', '2027-02-02']);
  });

  it('leaves out today, past days and every other state', () => {
    const states = [
      item('2026-12-31', '10', '예약가능'),
      item('2027-01-01', '10', '예약가능'),
      item('2027-01-02', '10', '공휴일'),
      item('2027-01-03', '10', '마감'),
      item('2027-01-04', '15', '추첨신청가능'),
      item('2027-01-05', '20', '예약불가'),
      item('2027-01-06', '20', '예약예정'),
      item('2027-01-07', '30', '휴관일'),
      item('2027-01-08', '20', '예약가능'),
    ];
    expect(collectOpenDates([{ states }], '2027-01-01')).toEqual([]);
  });

  it('needs a free slot on the same court when slots are given (관악)', () => {
    const states = [item('2027-01-02', '10', '예약가능'), item('2027-01-03', '10', '예약가능'), item('2027-02-01', '15', '추첨신청가능')];
    const slots = [
      { date: '20270102', use_yn: 'Y' }, { date: '20270102', use_yn: 'E' },
      { date: '20270103', use_yn: 'Y' }, { date: '20270103', use_yn: 'N' },
      { date: '20270201', use_yn: 'N' },
    ];
    expect(collectOpenDates([{ states, slots }], '2027-01-01')).toEqual(['2027-01-03']);
    expect(collectOpenDates([{ states, slots: [] }, { states: [], slots }], '2027-01-01')).toEqual([]);
  });
});

describe('FMCS_SCRAPE_TARGETS (dates only)', () => {
  it('adds the courts of 강남·강서·광진·구로·관악 by the codes checked on 2027-01-01', () => {
    const codes = FMCS_SCRAPE_TARGETS.filter((t) => t.datesOnly).map((t) => [t.svcId, t.baseUrl, t.companyCode, t.partCode, t.placeCodes.join()]);
    expect(codes).toEqual([
      ['INDEP_GN001', 'https://life.gangnam.go.kr', 'GNCC05', '04', '34,35,36,37'],
      ['INDEP_GN002', 'https://life.gangnam.go.kr', 'GNCC06', '04', '15,16'],
      ['INDEP_GN003', 'https://life.gangnam.go.kr', 'GNCC33', '04', '13,14,15,16'],
      ['INDEP_GS001', 'https://sports.gangseo.seoul.kr', 'GANGSEO02', '03', '2,3,4,5'],
      ['INDEP_GS002', 'https://sports.gangseo.seoul.kr', 'GANGSEO03', '02', '3,4,5,6'],
      ['INDEP_GS003', 'https://sports.gangseo.seoul.kr', 'GANGSEO05', '02', '2'],
      ['INDEP_GJ001', 'https://booking.gwangjin.or.kr', 'GWANGJIN04', '05', '2,5,6,7,13'],
      ['INDEP_GR001', 'https://www.guro-gurosportsclub.or.kr', 'GUROSP03', '03', '1,2,3'],
      ['INDEP_GA001', 'https://booking.gwanakgongdan.or.kr', 'KWAN_AK03', '02', '285,286,287,288'],
    ]);
    expect(FMCS_SCRAPE_TARGETS.filter((t) => t.needsFreeSlot).map((t) => t.svcId)).toEqual(['INDEP_GA001']);
  });
});

type Responder = (url: string, body: string) => { status: number; json: unknown };

/** Mock https.request: collect the written body, then answer via `respond`. */
function mockHttps(respond: Responder): void {
  mockRequest.mockImplementation(
    (url: string, _opts: unknown, callback: (res: EventEmitter & { statusCode: number }) => void) => {
      const req = Object.assign(new EventEmitter(), {
        destroy: vi.fn(),
        end: (body: string) => {
          const { status, json } = respond(url, body);
          const res = Object.assign(new EventEmitter(), { statusCode: status });
          Promise.resolve().then(() => {
            callback(res);
            res.emit('data', Buffer.from(JSON.stringify(json)));
            res.emit('end');
          });
        },
      });
      return req;
    },
  );
}

describe('scrapeFmcsCourt', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    // 2026-09-30 10:00 KST
    vi.setSystemTime(new Date('2026-09-30T01:00:00Z'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    mockRequest.mockReset();
  });

  const imun = FMCS_SCRAPE_TARGETS.find((t) => t.svcId === 'INDEP_DD002')!;

  it('POSTs one month-state request per court and month to the dfmc /course/sports/rest endpoint', async () => {
    mockHttps((_url, body) => {
      const place = new URLSearchParams(body).get('place_code');
      return { status: 200, json: place === '3' ? IMUN_COURT_A : IMUN_COURT_B };
    });

    const result = await scrapeFmcsCourt(imun);

    expect(result).toMatchObject({ svcId: 'INDEP_DD002', status: '접수중', availableSlots: 2, totalSlots: 2 });
    expect(mockRequest).toHaveBeenCalledTimes(4);
    const [url, opts] = mockRequest.mock.calls[0];
    expect(url).toBe('https://www.dfmc.kr:8443/course/sports/rest/facilities/place_month_state_list');
    // 광진은 User-Agent가 없으면 400을 준다.
    expect(opts).toMatchObject({ method: 'POST', headers: { 'User-Agent': expect.any(String) } });
  });

  it('sends company/part/base_date/place codes in the form body', async () => {
    const bodies: string[] = [];
    mockHttps((_url, body) => {
      bodies.push(body);
      return { status: 200, json: IMUN_COURT_A };
    });

    await scrapeFmcsCourt(imun);

    const first = new URLSearchParams(bodies[0]);
    expect(first.get('company_code')).toBe('DFMC02');
    expect(first.get('part_code')).toBe('09');
    expect(first.get('base_date')).toBe('20260930');
    expect(bodies.map((b) => `${new URLSearchParams(b).get('place_code')}/${new URLSearchParams(b).get('base_date')}`).sort())
      .toEqual(['3/20260930', '3/20261001', '4/20260930', '4/20261001']);
  });

  it('falls back to 외부예약 on the FMCS error payload for invalid codes', async () => {
    mockHttps(() => ({ status: 200, json: { description: 'User-Defined Exception (1)', error: true, message: '오류' } }));

    const result = await scrapeFmcsCourt(imun);

    expect(result).toMatchObject({ svcId: 'INDEP_DD002', status: '외부예약', availableSlots: 0, totalSlots: 0, failed: true });
  });

  it('falls back to 외부예약 on a non-2xx response', async () => {
    mockHttps(() => ({ status: 404, json: {} }));

    const result = await scrapeFmcsCourt(imun);

    expect(result).toMatchObject({ svcId: 'INDEP_DD002', status: '외부예약' });
  });

  it('returns the open days, and none at all when one court could not be read', async () => {
    mockHttps((_url, body) => ({ status: 200, json: new URLSearchParams(body).get('place_code') === '3' ? IMUN_COURT_A : IMUN_COURT_B }));
    expect((await scrapeFmcsCourt(imun)).openDates).toEqual(['2026-10-06']);

    mockHttps((_url, body) => (new URLSearchParams(body).get('place_code') === '3' ? { status: 200, json: IMUN_COURT_A } : { status: 500, json: {} }));
    expect(await scrapeFmcsCourt(imun)).toMatchObject({ failed: true, openDates: null });
  });

  it('keeps 외부예약 as the list status of a dates-only court', async () => {
    const umjangsan = FMCS_SCRAPE_TARGETS.find((t) => t.svcId === 'INDEP_GS001')!;
    mockHttps(() => ({ status: 200, json: [item('2026-09-30', '10', '예약가능'), item('2026-10-01', '10', '예약가능')] }));
    const result = await scrapeFmcsCourt(umjangsan);
    expect(result).toMatchObject({ status: '외부예약', openDates: ['2026-10-01'] });
    expect(result.failed).toBeUndefined();
  });

  it('reads slots for 관악 and fails when they cannot be read', async () => {
    const gwanak = FMCS_SCRAPE_TARGETS.find((t) => t.svcId === 'INDEP_GA001')!;
    const states = [item('2026-09-30', '10', '예약가능'), item('2026-10-01', '10', '예약가능'), item('2026-10-02', '10', '예약가능')];
    mockHttps((url) => ({ status: 200, json: url.endsWith('place_month_time_state_list') ? [{ date: '20261002', use_yn: 'N' }] : states }));
    expect((await scrapeFmcsCourt(gwanak)).openDates).toEqual(['2026-10-02']);

    mockHttps((url) => (url.endsWith('place_month_time_state_list') ? { status: 200, json: { error: true } } : { status: 200, json: states }));
    expect(await scrapeFmcsCourt(gwanak)).toMatchObject({ failed: true, openDates: null });
  });

  it.each([
    ['2026-12-14T14:59:00Z', ['20261214']],
    ['2026-12-14T15:00:00Z', ['20261215', '20270101']],
  ])('at %s asks for base dates %j', async (now, expected) => {
    vi.setSystemTime(new Date(now));
    const dates = new Set<string | null>();
    mockHttps((_url, body) => {
      dates.add(new URLSearchParams(body).get('base_date'));
      return { status: 200, json: [item('2026-12-14', '20', '예약완료'), item('2026-12-15', '20', '예약완료')] };
    });
    await scrapeFmcsCourt(imun);
    expect([...dates]).toEqual(expected);
  });

  it('never puts a query string in the URL (robots.txt of efmc forbids it) and never reads the day list', async () => {
    mockHttps(() => ({ status: 200, json: IMUN_COURT_A }));
    await Promise.all(FMCS_SCRAPE_TARGETS.map((t) => scrapeFmcsCourt(t)));
    const urls = mockRequest.mock.calls.map(([url]) => url as string);
    expect(urls.filter((url) => url.includes('?') || url.endsWith('/place_time_state_list'))).toEqual([]);
  });

  it('sends at most two requests at a time to one site', async () => {
    const active = new Map<string, number>();
    let most = 0;
    mockRequest.mockImplementation((url: string, _opts: unknown, callback: (res: EventEmitter & { statusCode: number }) => void) => {
      const { host } = new URL(url);
      active.set(host, (active.get(host) ?? 0) + 1);
      most = Math.max(most, active.get(host)!);
      return Object.assign(new EventEmitter(), {
        destroy: vi.fn(),
        end: () => setTimeout(() => {
          active.set(host, active.get(host)! - 1);
          const res = Object.assign(new EventEmitter(), { statusCode: 200 });
          callback(res);
          res.emit('data', Buffer.from(JSON.stringify(IMUN_COURT_A)));
          res.emit('end');
        }, 1),
      });
    });
    await Promise.all(FMCS_SCRAPE_TARGETS.map((t) => scrapeFmcsCourt(t)));
    expect(most).toBe(2);
  });

  it('tries a dropped connection once more, but not an error answer', async () => {
    let calls = 0;
    mockHttps(() => ({ status: 200, json: IMUN_COURT_A }));
    const answer = mockRequest.getMockImplementation()!;
    mockRequest.mockImplementation((...args: unknown[]) => {
      if (++calls > 1) return answer(...args);
      const req = Object.assign(new EventEmitter(), { destroy: vi.fn(), end: () => queueMicrotask(() => req.emit('error', new Error('ECONNRESET'))) });
      return req;
    });
    expect((await scrapeFmcsCourt(imun)).failed).toBeUndefined();
    expect(calls).toBe(5);

    mockRequest.mockReset();
    mockHttps(() => ({ status: 500, json: {} }));
    expect((await scrapeFmcsCourt(imun)).failed).toBe(true);
    await vi.waitFor(() => expect(mockRequest).toHaveBeenCalledTimes(4));
  });

  it('cuts off a site that keeps trickling data, which never counts as an idle socket', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-09-10T01:00:00Z'));
    mockRequest.mockImplementation((_url: string, _opts: unknown, callback: (res: EventEmitter & { statusCode: number }) => void) => {
      const res = Object.assign(new EventEmitter(), { statusCode: 200 });
      let timer: ReturnType<typeof setInterval>;
      const req = Object.assign(new EventEmitter(), {
        destroy: (error: Error) => { clearInterval(timer); req.emit('error', error); },
        end: () => { callback(res); timer = setInterval(() => res.emit('data', Buffer.from(' ')), 1_000); },
      });
      return req;
    });
    const done = scrapeFmcsCourt(imun);
    await vi.advanceTimersByTimeAsync(20_000);
    expect((await Promise.race([done, Promise.resolve(null)]))?.failed).toBe(true);
  });

  it('gives up on requests that waited too long, so a hanging site cannot stall the whole run', async () => {
    mockRequest.mockImplementation(() => {
      const req = Object.assign(new EventEmitter(), {
        destroy: (error: Error) => req.emit('error', error),
        end: () => setTimeout(() => {
          vi.setSystemTime(Date.now() + 6_000);
          req.emit('timeout');
        }, 1),
      });
      return req;
    });
    const efmc = FMCS_SCRAPE_TARGETS.filter((t) => t.baseUrl === 'https://www.efmc.or.kr');
    const results = await Promise.all(efmc.map((t) => scrapeFmcsCourt(t)));
    expect(results.every((r) => r.failed)).toBe(true);
    expect(mockRequest.mock.calls.length).toBeLessThan(8);
  });

  it('verifies certificates, adding only the intermediates that some sites leave out', async () => {
    mockHttps(() => ({ status: 200, json: IMUN_COURT_A }));
    await scrapeFmcsCourt(imun);
    expect(agentOptions).toHaveLength(1);
    const { ca, ...rest } = agentOptions[0] as { ca: string[]; rejectUnauthorized?: boolean };
    // 연결을 새로 맺을 때마다 몇 초씩 밀리곤 해서 재사용하고, 쉬는 연결은 곧 닫는다.
    expect(rest).toEqual({ keepAlive: true, timeout: expect.any(Number) });
    expect(ca.slice(0, rootCertificates.length)).toEqual([...rootCertificates]);
    const extra = ca.slice(rootCertificates.length).map((pem) => new X509Certificate(pem));
    expect(extra.map((cert) => cert.subject.split('\n').at(-1))).toEqual([
      'CN=TuringSign RSA Secure CA 2', 'CN=Thawte G5 TLS RSA4096 SHA384 2022 CA1', 'CN=GlobalSign RSA OV SSL CA 2018',
    ]);
    // 넣은 중간 인증서도 공인 루트가 서명한 것이어야 한다.
    const roots = rootCertificates.map((pem) => new X509Certificate(pem));
    expect(extra.every((cert) => roots.some((root) => cert.checkIssued(root) && cert.verify(root.publicKey)))).toBe(true);
  });
});
