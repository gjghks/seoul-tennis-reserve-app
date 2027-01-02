import { parseKST } from '@/lib/date';

const DAY = 24 * 60;
const DEFAULT_LENGTH = 2 * 60;
/** 종료가 시작보다 빠르면 다음 날로 본다. 이보다 길면 시간을 잘못 고른 것이다. */
const MAX_OVERNIGHT = 6 * 60;

function toMinutes(time: unknown): number {
  const [, hours, minutes] = (typeof time === 'string' && time.match(/^([01]\d|2[0-3]):([0-5]\d)(:\d{2})?$/)) || [];
  return hours ? Number(hours) * 60 + Number(minutes) : Number.NaN;
}

/** 시작~종료로 쓸 수 있는 시간인지. 자정을 넘기는 경기(23:00~01:00)는 허용한다. */
export function isPlayTimeRange(start: unknown, end: unknown): boolean {
  const length = toMinutes(end) - toMinutes(start);
  return length > 0 || (length < 0 && length + DAY <= MAX_OVERNIGHT);
}

/** 경기가 이미 시작했는지(KST). 읽을 수 없는 시간은 시작한 것으로 보지 않는다. */
export function hasStarted(playDate: unknown, start: unknown): boolean {
  return parseKST(`${playDate}T${String(start).slice(0, 5)}:00`).getTime() <= Date.now();
}

/** 시작 시간을 바꾼 뒤의 종료 시간. 직접 고른 종료는 맞는 동안 그대로 두고, 아니면 시작 두 시간 뒤로 옮긴다. */
export function endTimeAfterStartChange(start: string, end: string, endChosen: boolean): string {
  if (!end || (endChosen && isPlayTimeRange(start, end))) return end;
  const minutes = (toMinutes(start) + DEFAULT_LENGTH) % DAY;
  return [Math.floor(minutes / 60), minutes % 60].map((n) => String(n).padStart(2, '0')).join(':');
}
