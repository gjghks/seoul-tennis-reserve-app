export interface ScrapedCourtStatus {
  svcId: string;
  status: string;
  availableSlots: number;
  totalSlots: number;
  scrapedAt: string;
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
    failed: true,
  };
}

function findTodayCell(html: string, todayLabel: string): string | null {
  const tableMatch = html.match(/<table[^>]*class=["'][^"']*tbl_scm1[^"']*["'][^>]*>[\s\S]*?<\/table>/i);
  const source = tableMatch?.[0] ?? html;
  const tdMatches = source.match(/<td\b[^>]*>[\s\S]*?<\/td>/gi) ?? [];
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
