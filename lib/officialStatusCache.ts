import { lastOfficialReading, readOfficialStatus } from '@/lib/receptionStatus';

/** 상세 화면을 열 때 공식 예약 페이지의 상태를 보여주기 위한 캐시. 서울시 사이트에 부담을 주지 않도록 요청 수를 제한한다. */
export interface OfficialStatus {
  status: string;
  checkedAt: string;
}

const KEEP_MS = 5 * 60_000;
const KEEP_FAILURE_MS = 60_000;
const MAX_READS_PER_MINUTE = 30;

const pending = new Map<string, Promise<void>>();
const failedAt = new Map<string, number>();
let recentReads: number[] = [];

/** 최근 5분 안에 읽은 상태. 알림 확인(check-alerts)이 더 나중에 읽었으면 그 값을 쓴다. */
function recentReading(svcId: string): OfficialStatus | null {
  const reading = lastOfficialReading(svcId);
  return reading && Date.now() - reading.at < KEEP_MS
    ? { status: reading.status, checkedAt: new Date(reading.at).toISOString() }
    : null;
}

/** 읽지 못했거나 요청 한도를 넘으면 null. */
export async function getOfficialStatus(svcId: string): Promise<OfficialStatus | null> {
  const recent = recentReading(svcId);
  if (recent) return recent;

  if (!pending.has(svcId)) {
    const now = Date.now();
    for (const [id, at] of failedAt) if (now - at >= KEEP_FAILURE_MS) failedAt.delete(id);
    recentReads = recentReads.filter((at) => now - at < 60_000);
    if (failedAt.has(svcId) || recentReads.length >= MAX_READS_PER_MINUTE) return null;
    recentReads.push(now);
    pending.set(svcId, readOfficialStatus(svcId).then(
      () => {},
      (error) => {
        console.warn('Official status for a court page failed:', String(error));
        failedAt.set(svcId, Date.now());
      }
    ).finally(() => pending.delete(svcId)));
  }
  await pending.get(svcId);
  return recentReading(svcId);
}
