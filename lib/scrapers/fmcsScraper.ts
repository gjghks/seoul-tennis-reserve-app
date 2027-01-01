/**
 * FMCS (Facility Management Common System) Scraper
 *
 * 여러 자치구 시설관리공단이 같은 예약 시스템을 쓴다(은평·동대문·강남·강서·광진·구로·관악).
 *   POST {baseUrl}{restPath}/facilities/place_month_state_list
 *     → base_date가 든 달의 달력(앞뒤 달 며칠 포함). 한 코트에 한 번.
 *     → state_cd: 10=예약가능, 15=추첨 접수, 20=예약완료/예약불가/예약예정/마감, 30=휴관일
 *     → state_cd만으로는 알 수 없다. 10인데 '마감'(당일 마감 뒤)이나 '공휴일'일 수 있고,
 *       '예약불가'는 대관하지 않는 요일이나 접수 기간이 아닌 날이라 마감이 아니다.
 *   POST .../facilities/place_month_time_state_list → 그 달의 시간표(use_yn: N=빈 칸). 관악만 쓴다.
 *     다른 시설에서는 하루 시간표와 어긋나는 곳이 있어 믿지 않는다.
 *   하루 시간표(place_time_state_list)는 쓰지 않는다. 필요 없는 정보까지 들어 있다.
 *
 * 주소에 ?를 붙이지 않는다(efmc.or.kr의 robots.txt가 금지한다).
 */

import https from 'node:https';
import { rootCertificates } from 'node:tls';
import { getKSTComponents, getKSTDateString } from '@/lib/date';
import { INTERMEDIATE_CERTS } from './intermediateCerts';
import type { ScrapedCourtStatus } from './jungrangScraper';

// cron-job.org는 30초 안에 답이 없으면 실패로 세고, 실패가 이어지면 작업을 끈다.
// 줄을 선 지 MAX_QUEUE_MS가 지나면 보내지 않으므로 늦어도 18초쯤에는 모두 끝난다.
const REQUEST_TIMEOUT_MS = 6_000;
const MAX_QUEUE_MS = 12_000;
const MAX_PARALLEL_PER_SITE = 2;
// 이날부터 다음 달 달력도 읽는다. 가장 이른 강서구립이 15일 무렵, 늦은 곳은 25일 무렵에 다음 달 예약을 연다.
const NEXT_MONTH_FROM_DAY = 15;

export interface FmcsCourtConfig {
  svcId: string;
  baseUrl: string;        // e.g. 'https://www.efmc.or.kr' or 'https://www.dfmc.kr:8443'
  restPath: string;       // REST root under baseUrl: '/rest' (efmc) or '/course/sports/rest' (dfmc)
  companyCode: string;    // FMCS company code
  partCode: string;       // FMCS part (facility category) code
  placeCodes: string[];   // FMCS place (court) codes — one per court, aggregated for today's status
  district: string;       // e.g. '은평구', '동대문구'
  /** 예약 가능한 날만 모은다. 목록의 상태는 '외부예약'으로 둔다. */
  datesOnly?: boolean;
  /** 자리가 거의 없어도 늘 '예약가능'이라, 시간표에 빈 칸이 있는 날만 센다. */
  needsFreeSlot?: boolean;
}

export interface FmcsMonthStateItem {
  date: string;        // YYYY-MM-DD
  state_cd: string;
  state_nm: string;    // human-readable state name
}

export interface FmcsSlotItem {
  date: string;        // YYYYMMDD (상태 목록과 형식이 다르다)
  use_yn: string;      // 'N'=빈 칸, 'Y'=예약됨, 'E'=마감
}

/**
 * FMCS scrape targets
 *
 * Codes discovered via the FMCS REST API hierarchy:
 *   {restPath}/common/company → {restPath}/common/part → {restPath}/common/place
 *
 * Eunpyeong (efmc.or.kr):
 *   All three are now under company=EFMC01(은평종합스포츠타운); verified 2026-12-30.
 *   EP001 구민체육센터 구립테니스장: part=15, place=3/4/5 (1~3면)
 *   EP002 북한산 장미테니스장: part=19, place=9/10 (1~2면)
 *   EP003 선정테니스장: part=23, place=12/13/14 (1~3면)
 *   Old company codes EFMC/EFMC04/EFMC06 return {"error":true,"message":"오류"}
 *
 * Dongdaemun (dfmc.kr:8443, restPath=/course/sports/rest — /rest/... returns 404):
 *   DD002 이문체육문화센터: company=DFMC02, part=09(테니스장), place=3/4 (코트A/코트B)
 *   DD003 중랑천제1체육공원: company=DFMC09(중랑천체육시설), part=03(테니스장), place=2/3 (테니스[1코트]/[2코트])
 *   (verified 2026-09-29 via common/place; old codes 0901/0301 return {"error":true,"message":"오류"})
 *
 * 강남·강서·광진·구로·관악 (datesOnly): 2027-01-01 확인. 코트마다 온라인 대관하는 면만 들어 있다.
 */
export const FMCS_SCRAPE_TARGETS: FmcsCourtConfig[] = [
  // 은평구 - 은평구립테니스장 (3면)
  {
    svcId: 'INDEP_EP001',
    baseUrl: 'https://www.efmc.or.kr',
    restPath: '/rest',
    companyCode: 'EFMC01',
    partCode: '15',
    placeCodes: ['3', '4', '5'],
    district: '은평구',
  },
  // 은평구 - 장미테니스장
  {
    svcId: 'INDEP_EP002',
    baseUrl: 'https://www.efmc.or.kr',
    restPath: '/rest',
    companyCode: 'EFMC01',
    partCode: '19',
    placeCodes: ['9', '10'],
    district: '은평구',
  },
  // 은평구 - 선정테니스장
  {
    svcId: 'INDEP_EP003',
    baseUrl: 'https://www.efmc.or.kr',
    restPath: '/rest',
    companyCode: 'EFMC01',
    partCode: '23',
    placeCodes: ['12', '13', '14'],
    district: '은평구',
  },
  // 동대문구 - 이문체육문화센터 (코트A/B)
  {
    svcId: 'INDEP_DD002',
    baseUrl: 'https://www.dfmc.kr:8443',
    restPath: '/course/sports/rest',
    companyCode: 'DFMC02',
    partCode: '09',
    placeCodes: ['3', '4'],
    district: '동대문구',
  },
  // 동대문구 - 중랑천제1체육공원 (온라인 대관 1·2코트만)
  {
    svcId: 'INDEP_DD003',
    baseUrl: 'https://www.dfmc.kr:8443',
    restPath: '/course/sports/rest',
    companyCode: 'DFMC09',
    partCode: '03',
    placeCodes: ['2', '3'],
    district: '동대문구',
  },
  // 강남구 - 봉은 (1~4코트)
  {
    svcId: 'INDEP_GN001',
    baseUrl: 'https://life.gangnam.go.kr',
    restPath: '/rest',
    companyCode: 'GNCC05',
    partCode: '04',
    placeCodes: ['34', '35', '36', '37'],
    district: '강남구',
    datesOnly: true,
  },
  // 강남구 - 포이 (코트A/B)
  {
    svcId: 'INDEP_GN002',
    baseUrl: 'https://life.gangnam.go.kr',
    restPath: '/rest',
    companyCode: 'GNCC06',
    partCode: '04',
    placeCodes: ['15', '16'],
    district: '강남구',
    datesOnly: true,
  },
  // 강남구 - 세곡체육공원 (1~4번)
  {
    svcId: 'INDEP_GN003',
    baseUrl: 'https://life.gangnam.go.kr',
    restPath: '/rest',
    companyCode: 'GNCC33',
    partCode: '04',
    placeCodes: ['13', '14', '15', '16'],
    district: '강남구',
    datesOnly: true,
  },
  // 강서구 - 우장산 (1~4코트)
  {
    svcId: 'INDEP_GS001',
    baseUrl: 'https://sports.gangseo.seoul.kr',
    restPath: '/rest',
    companyCode: 'GANGSEO02',
    partCode: '03',
    placeCodes: ['2', '3', '4', '5'],
    district: '강서구',
    datesOnly: true,
  },
  // 강서구 - 강서구립 (3~6코트)
  {
    svcId: 'INDEP_GS002',
    baseUrl: 'https://sports.gangseo.seoul.kr',
    restPath: '/rest',
    companyCode: 'GANGSEO03',
    partCode: '02',
    placeCodes: ['3', '4', '5', '6'],
    district: '강서구',
    datesOnly: true,
  },
  // 강서구 - 황금내 (1면)
  {
    svcId: 'INDEP_GS003',
    baseUrl: 'https://sports.gangseo.seoul.kr',
    restPath: '/rest',
    companyCode: 'GANGSEO05',
    partCode: '02',
    placeCodes: ['2'],
    district: '강서구',
    datesOnly: true,
  },
  // 광진구 - 아차산배수지체육공원 (1~5면)
  {
    svcId: 'INDEP_GJ001',
    baseUrl: 'https://booking.gwangjin.or.kr',
    restPath: '/rest',
    companyCode: 'GWANGJIN04',
    partCode: '05',
    placeCodes: ['2', '5', '6', '7', '13'],
    district: '광진구',
    datesOnly: true,
  },
  // 구로구 - 고척근린공원 (코트 A~C)
  {
    svcId: 'INDEP_GR001',
    baseUrl: 'https://www.guro-gurosportsclub.or.kr',
    restPath: '/rest',
    companyCode: 'GUROSP03',
    partCode: '03',
    placeCodes: ['1', '2', '3'],
    district: '구로구',
    datesOnly: true,
  },
  // 관악구 - 관악구민운동장 (1~4번)
  {
    svcId: 'INDEP_GA001',
    baseUrl: 'https://booking.gwanakgongdan.or.kr',
    restPath: '/rest',
    companyCode: 'KWAN_AK03',
    partCode: '02',
    placeCodes: ['285', '286', '287', '288'],
    district: '관악구',
    datesOnly: true,
    needsFreeSlot: true,
  },
];

/** 읽을 달마다 하나씩, YYYYMMDD. */
function getBaseDates(today: string): string[] {
  const { year, month, day } = getKSTComponents(today);
  const dates = [today.replaceAll('-', '')];
  if (day >= NEXT_MONTH_FROM_DAY) {
    dates.push(month === 12 ? `${year + 1}0101` : `${year}${String(month + 1).padStart(2, '0')}01`);
  }
  return dates;
}

function getFallbackResult(svcId: string, scrapedAt: string): ScrapedCourtStatus {
  return {
    svcId,
    status: '외부예약',
    availableSlots: 0,
    totalSlots: 0,
    scrapedAt,
    openDates: null,
    failed: true,
  };
}

// 새 연결은 몇 초씩 밀리거나 끊기곤 해서 재사용한다. 쉬는 연결은 timeout 뒤에 닫힌다.
const fmcsAgent = new https.Agent({ ca: [...rootCertificates, ...INTERMEDIATE_CERTS], keepAlive: true, timeout: REQUEST_TIMEOUT_MS });

const sites = new Map<string, { active: number; waiting: (() => void)[] }>();

/** 한 사이트에 동시에 보내는 요청 수를 제한한다. 너무 오래 기다린 요청은 보내지 않고 실패로 둔다. */
async function withSiteLimit<T>(baseUrl: string, task: () => Promise<T>): Promise<T> {
  const site = sites.get(baseUrl) ?? { active: 0, waiting: [] };
  sites.set(baseUrl, site);
  const queuedAt = Date.now();
  if (site.active >= MAX_PARALLEL_PER_SITE) await new Promise<void>((resolve) => site.waiting.push(resolve));
  else site.active++;
  try {
    const isLate = () => Date.now() - queuedAt > MAX_QUEUE_MS;
    if (isLate()) throw new Error(`FMCS site too slow: ${baseUrl}`);
    // 연결이 끊긴 것만 한 번 더 시도한다. 오류 응답은 여기서 던져지지 않는다.
    return await task().catch((error) => {
      if (isLate()) throw error;
      return task();
    });
  } finally {
    // 기다리는 요청이 있으면 자리를 그대로 넘긴다.
    const next = site.waiting.shift();
    if (next) next();
    else site.active--;
  }
}

function httpsPostForm(url: string, body: string, timeoutMs: number): Promise<{ status: number; text: string }> {
  return new Promise((resolve, reject) => {
    // https의 timeout은 연결이 쉬는 시간만 잰다. 조금씩 계속 보내는 사이트도 끊도록 전체 시간을 따로 잰다.
    const fail = (error: Error) => {
      clearTimeout(deadline);
      reject(error);
    };
    const deadline = setTimeout(() => req.destroy(new Error('FMCS request timed out')), timeoutMs);
    const req = https.request(
      url,
      {
        method: 'POST',
        agent: fmcsAgent,
        timeout: timeoutMs,
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
          'Content-Length': Buffer.byteLength(body),
          'Accept': 'application/json, text/javascript, */*; q=0.01',
          'X-Requested-With': 'XMLHttpRequest',
          'User-Agent': 'Mozilla/5.0',
        },
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => {
          clearTimeout(deadline);
          resolve({ status: res.statusCode ?? 0, text: Buffer.concat(chunks).toString('utf-8') });
        });
        res.on('error', fail);
      },
    );
    req.on('timeout', () => req.destroy(new Error('FMCS request timed out')));
    req.on('error', fail);
    req.end(body);
  });
}

async function fmcsPost(baseUrl: string, path: string, params: Record<string, string>): Promise<unknown> {
  const url = `${baseUrl}${path}`;
  const body = new URLSearchParams(params).toString();

  const { status, text } = await withSiteLimit(baseUrl, () => httpsPostForm(url, body, REQUEST_TIMEOUT_MS));
  if (status < 200 || status >= 300) {
    throw new Error(`FMCS POST ${path} failed (${status})`);
  }
  return JSON.parse(text);
}

/** 한 코트의 한 달 치 목록. */
async function getMonthList<T>(config: FmcsCourtConfig, list: string, placeCode: string, baseDate: string): Promise<T[]> {
  const data = await fmcsPost(config.baseUrl, `${config.restPath}/facilities/${list}`, {
    company_code: config.companyCode,
    part_code: config.partCode,
    place_code: placeCode,
    base_date: baseDate,
    rent_type: '1001',
    mem_no: '',
  });

  if (!Array.isArray(data)) {
    // Invalid codes come back as HTTP 200 {"error":true,"message":"오류"}
    throw new Error(`Unexpected FMCS response format: ${JSON.stringify(data).slice(0, 200)}`);
  }

  return data as T[];
}

type DayState = 'available' | 'closed' | 'unavailable';

/** 이름까지 확인한다. 모르는 이름은 가능도 마감도 아닌 것으로 둔다. */
function classifyDayState({ state_cd, state_nm }: FmcsMonthStateItem): DayState {
  if (state_cd === '10' && state_nm === '예약가능') return 'available';
  if ((state_cd === '10' || state_cd === '20') && (state_nm === '예약완료' || state_nm === '마감')) return 'closed';
  return 'unavailable';
}

/** 한 코트의 달력. slots를 주면 그 코트의 시간표에 빈 칸이 있는 날만 센다. */
export interface FmcsCourtCalendar {
  states: FmcsMonthStateItem[];
  slots?: FmcsSlotItem[];
}

/** 내일부터, 한 코트라도 예약할 수 있는 날(YYYY-MM-DD). */
export function collectOpenDates(courts: FmcsCourtCalendar[], today: string): string[] {
  const open = courts.flatMap(({ states, slots }) => {
    const free = slots && new Set(slots.filter((slot) => slot.use_yn === 'N').map((slot) => slot.date));
    return states
      .filter((entry) => entry.date > today && classifyDayState(entry) === 'available')
      .map((entry) => entry.date)
      .filter((date) => !free || free.has(date.replaceAll('-', '')));
  });
  return [...new Set(open)].sort();
}

/**
 * Aggregate today's state across a facility's courts (one month-state list per court).
 * Returns null when today is missing from every list.
 */
export function resolveTodayStatus(
  monthStatesPerCourt: FmcsMonthStateItem[][],
  todayStr: string,
): Pick<ScrapedCourtStatus, 'status' | 'availableSlots' | 'totalSlots'> | null {
  const todayStates = monthStatesPerCourt
    .map((items) => items.find((item) => item.date === todayStr))
    .filter((item): item is FmcsMonthStateItem => item !== undefined)
    .map(classifyDayState);

  if (todayStates.length === 0) return null;

  const availableSlots = todayStates.filter((state) => state === 'available').length;
  let status = '외부예약';
  if (availableSlots > 0) {
    status = '접수중';
  } else if (todayStates.includes('closed')) {
    status = '예약마감';
  }

  return { status, availableSlots, totalSlots: todayStates.length };
}

/** 한 시설의 오늘 상태와 예약 가능한 날 (모든 코트) */
export async function scrapeFmcsCourt(config: FmcsCourtConfig): Promise<ScrapedCourtStatus> {
  const scrapedAt = new Date().toISOString();
  const today = getKSTDateString();

  try {
    const readAll = async <T>(list: string, placeCode: string) =>
      (await Promise.all(getBaseDates(today).map((baseDate) => getMonthList<T>(config, list, placeCode, baseDate)))).flat();
    // Promise.all: any court failing falls back to '외부예약' rather than a partial (possibly wrong) status
    const courts = await Promise.all(config.placeCodes.map(async (placeCode): Promise<FmcsCourtCalendar> => {
      const [states, slots] = await Promise.all([
        readAll<FmcsMonthStateItem>('place_month_state_list', placeCode),
        config.needsFreeSlot ? readAll<FmcsSlotItem>('place_month_time_state_list', placeCode) : undefined,
      ]);
      return { states, slots };
    }));
    const resolved = resolveTodayStatus(courts.map((court) => court.states), today);

    if (!resolved) {
      // Today not found in response — might be outside the month range
      return getFallbackResult(config.svcId, scrapedAt);
    }

    return {
      svcId: config.svcId,
      ...resolved,
      ...(config.datesOnly && { status: '외부예약' }),
      openDates: collectOpenDates(courts, today),
      scrapedAt,
    };
  } catch (error) {
    console.error(`[FmcsScraper] Failed to scrape ${config.svcId}:`, error);
    return getFallbackResult(config.svcId, scrapedAt);
  }
}
