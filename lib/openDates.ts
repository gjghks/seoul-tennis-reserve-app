import { createClient } from '@supabase/supabase-js';
import { fetchWithin, OPTIONAL_READ_MS } from '@/lib/fetchWithin';
import { FMCS_SCRAPE_TARGETS } from '@/lib/scrapers/fmcsScraper';
import { SCRAPE_TARGETS } from '@/lib/scrapers/jungrangScraper';
import { OPEN_DATES_MAX_AGE_MS } from '@/lib/openDatesAge';

export interface OpenDatesInfo {
  /** 예약할 수 있는 날(YYYY-MM-DD). 비어 있으면 확인했지만 없는 것이다. */
  dates: string[];
  checkedAt: string;
}

const COLLECTED = new Set([...SCRAPE_TARGETS, ...FMCS_SCRAPE_TARGETS].map((target) => target.svcId));

/** scrape-external이 모은 예약 가능한 날. 수집하지 않는 코트이거나 모르면 null. 서버에서만 쓴다. */
export async function getOpenDates(svcId: string): Promise<OpenDatesInfo | null> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!COLLECTED.has(svcId) || !url || !key) return null;
  try {
    const { data, error } = await createClient(url, key, { global: { fetch: fetchWithin(OPTIONAL_READ_MS) } })
      .from('court_status_cache').select('open_dates, open_dates_at').eq('svc_id', svcId).maybeSingle();
    if (error) throw error;
    if (!data?.open_dates || !data.open_dates_at || Date.now() - Date.parse(data.open_dates_at) > OPEN_DATES_MAX_AGE_MS) return null;
    return { dates: data.open_dates, checkedAt: data.open_dates_at };
  } catch (error) {
    console.error('Failed to read open dates:', error);
    return null;
  }
}
