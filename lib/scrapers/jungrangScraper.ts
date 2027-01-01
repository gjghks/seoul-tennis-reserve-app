import { getKSTDateString } from '@/lib/date';

export interface ScrapedCourtStatus {
  svcId: string;
  status: string;
  availableSlots: number;
  totalSlots: number;
  scrapedAt: string;
  /** 내일부터 예약할 수 있는 날(YYYY-MM-DD). null이면 모름. */
  openDates: string[] | null;
  /** 가져오지 못해 '외부예약'으로 대신한 결과. */
  failed?: boolean;
}

export interface CourtScrapeConfig {
  svcId: string;
  url: string;
}

const REQUEST_TIMEOUT_MS = 8_000;

// 중랑구립(INDEP_JN001)·용마폭포공원(INDEP_JN002)은 수집하지 않는다. jnrent2 달력은 자리가 없어도 늘
// '예약가능 시간확인' 링크를 보여주고, 실제 시간표는 로그인해야 나온다(2026-12-30 확인). '외부예약'으로 둔다.
export const SCRAPE_TARGETS: CourtScrapeConfig[] = [
  {
    svcId: 'INDEP_JN003',
    url: 'https://tennis.jungnangimc.or.kr/page/rent/s01.od.list.php',
  },
];

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function getTodayKstLabel(): string {
  const nowKst = new Date(Date.now() + 9 * 60 * 60 * 1000);
  const month = String(nowKst.getUTCMonth() + 1).padStart(2, '0');
  const day = String(nowKst.getUTCDate()).padStart(2, '0');
  return `${month}.${day}`;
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

function findTodayCell(html: string, todayLabel: string): string | null {
  // 같은 클래스의 운영시간 표가 달력보다 먼저 나오므로 표로 좁히지 않고 날짜 칸을 직접 찾는다.
  const tdMatches = html.match(/<td\b[^>]*>[\s\S]*?<\/td>/gi) ?? [];
  const datePattern = new RegExp(`<h6[^>]*>\\s*${escapeRegex(todayLabel)}\\s*<\\/h6>`, 'i');

  for (const td of tdMatches) {
    if (datePattern.test(td)) {
      return td;
    }
  }

  return null;
}

function parseMyeonmokCell(tdHtml: string): Pick<ScrapedCourtStatus, 'status' | 'availableSlots' | 'totalSlots'> {
  const availableSlots = (tdHtml.match(/<span[^>]*class=["'][^"']*status_y[^"']*["'][^>]*>[\s\S]*?<\/span>/gi) ?? []).length;
  const closedSlots = (tdHtml.match(/<span[^>]*class=["'][^"']*status_[er][^"']*["'][^>]*>[\s\S]*?<\/span>/gi) ?? []).length;
  const totalSlots = availableSlots + closedSlots;

  let status: ScrapedCourtStatus['status'] = '외부예약';
  if (availableSlots > 0) {
    status = '접수중';
  } else if (totalSlots > 0 && closedSlots === totalSlots) {
    status = '예약마감';
  }

  return {
    status,
    availableSlots,
    totalSlots,
  };
}

/** 내일부터 예약할 부가 남은 날. 날짜는 예약 링크에 적힌 것을 쓴다(달력에는 연도가 없다). */
function findOpenDates(html: string, todayCell: string, today: string): string[] {
  const calendar = (html.match(/<td\b[^>]*>[\s\S]*?<\/td>/gi) ?? []).filter((td) => /<h6/i.test(td));
  const cells = calendar.slice(calendar.indexOf(todayCell) + 1).filter((td) => parseMyeonmokCell(td).availableSlots > 0);
  const dates = cells.map((td) => {
    const date = td.match(/rent_odchk1\('[^']*',\s*'(\d{4}-\d{2}-\d{2})'/)?.[1];
    if (!date) throw new Error('예약 링크에서 날짜를 찾지 못함');
    return date;
  });
  return [...new Set(dates)].filter((date) => date > today).sort();
}

async function fetchHtml(url: string): Promise<string> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      cache: 'no-store',
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new Error(`Failed to fetch external page (${response.status})`);
    }

    return await response.text();
  } finally {
    clearTimeout(timeoutId);
  }
}

export async function scrapeJungrangCourt(config: CourtScrapeConfig): Promise<ScrapedCourtStatus> {
  const scrapedAt = new Date().toISOString();

  try {
    const html = await fetchHtml(config.url);
    const todayCell = findTodayCell(html, getTodayKstLabel());
    if (!todayCell) {
      return getFallbackResult(config.svcId, scrapedAt);
    }

    const parsed = parseMyeonmokCell(todayCell);

    return {
      svcId: config.svcId,
      status: parsed.status,
      availableSlots: parsed.availableSlots,
      totalSlots: parsed.totalSlots,
      openDates: findOpenDates(html, todayCell, getKSTDateString()),
      scrapedAt,
    };
  } catch (error) {
    console.error(`[JungrangScraper] Failed to scrape ${config.svcId}:`, error);
    return getFallbackResult(config.svcId, scrapedAt);
  }
}

export async function scrapeAllJungrangCourts(): Promise<ScrapedCourtStatus[]> {
  const results = await Promise.all(SCRAPE_TARGETS.map((target) => scrapeJungrangCourt(target)));
  return results;
}
