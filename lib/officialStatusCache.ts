import { readOfficialStatus } from '@/lib/receptionStatus';

/** 상세 화면을 열 때 공식 예약 페이지의 상태를 보여주기 위한 캐시. 서울시 사이트에 부담을 주지 않도록 요청 수를 제한한다. */
export interface OfficialStatus {
  status: string;
  checkedAt: string;
}

const KEEP_MS = 5 * 60_000;
const KEEP_FAILURE_MS = 60_000;
const MAX_READS_PER_MINUTE = 30;

const cache = new Map<string, { result: Promise<OfficialStatus | null>; expiresAt: number }>();
let recentReads: number[] = [];

/** 읽지 못했거나 요청 한도를 넘으면 null. */
export function getOfficialStatus(svcId: string): Promise<OfficialStatus | null> {
  const now = Date.now();
  for (const [id, entry] of cache) if (entry.expiresAt <= now) cache.delete(id);
  const cached = cache.get(svcId);
  if (cached) return cached.result;

  recentReads = recentReads.filter((at) => now - at < 60_000);
  if (recentReads.length >= MAX_READS_PER_MINUTE) return Promise.resolve(null);
  recentReads.push(now);

  const entry = {
    expiresAt: now + KEEP_MS,
    result: readOfficialStatus(svcId).then(
      (status) => ({ status, checkedAt: new Date().toISOString() }),
      (error) => {
        console.warn('Official status for a court page failed:', String(error));
        entry.expiresAt = Date.now() + KEEP_FAILURE_MS;
        return null;
      }
    ) as Promise<OfficialStatus | null>,
  };
  cache.set(svcId, entry);
  return entry.result;
}
