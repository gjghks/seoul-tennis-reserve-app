/**
 * 이 서비스의 모든 시간은 KST(Asia/Seoul, UTC+9) 기준이다. 서버(UTC)나 사용자 기기의 시간대에 의존하지 않도록
 * 날짜 해석·표시·"오늘" 판정은 `getHours()`나 `toISOString().split('T')` 대신 이 파일의 함수를 쓴다.
 * DB의 timestamptz와 API의 updatedAt은 절대 시각(ISO, Z)이므로 `toISOString()` 그대로 저장한다.
 */
export const KST_TIMEZONE = 'Asia/Seoul';
const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

const pad = (n: number) => String(n).padStart(2, '0');

/** 시간대가 없는 문자열(서울시 API, date 컬럼, datetime-local 입력)은 KST로, 있는 문자열은 그대로 해석한다. */
export function parseKST(value: string): Date {
  const iso = value.trim().replace(' ', 'T');
  if (/T.*(Z|[+-]\d{2}(:?\d{2})?)$/i.test(iso)) return new Date(iso);
  const naive = iso.replace(/\.\d+$/, '');
  return new Date(`${naive}${naive.includes('T') ? '' : 'T00:00:00'}+09:00`);
}

export function getKSTComponents(date: Date | string = new Date()): {
  year: number;
  month: number;
  day: number;
  /** 0 = 일요일 */
  weekday: number;
  hours: number;
  minutes: number;
  seconds: number;
} {
  const instant = typeof date === 'string' ? parseKST(date) : date;
  const kst = new Date(instant.getTime() + KST_OFFSET_MS);

  return {
    year: kst.getUTCFullYear(),
    month: kst.getUTCMonth() + 1,
    day: kst.getUTCDate(),
    weekday: kst.getUTCDay(),
    hours: kst.getUTCHours(),
    minutes: kst.getUTCMinutes(),
    seconds: kst.getUTCSeconds(),
  };
}

/** YYYY-MM-DD */
export function getKSTDateString(date?: Date | string): string {
  const { year, month, day } = getKSTComponents(date);
  return `${year}-${pad(month)}-${pad(day)}`;
}

/** 이번 달까지 최근 count개월의 YYYY-MM (오래된 순) */
export function getRecentKSTMonths(count: number): string[] {
  const { year, month } = getKSTComponents();
  return Array.from({ length: count }, (_, i) => {
    const index = year * 12 + (month - 1) - (count - 1 - i);
    return `${Math.floor(index / 12)}-${pad((index % 12) + 1)}`;
  });
}

/** ko-KR 표기. 표시할 항목을 options로 지정한다. */
export function formatKST(
  date: Date | string,
  options: Omit<Intl.DateTimeFormatOptions, 'timeZone'>,
): string {
  const instant = typeof date === 'string' ? parseKST(date) : date;
  return instant.toLocaleString('ko-KR', { ...options, timeZone: KST_TIMEZONE });
}

/** `<input type="datetime-local">` 값. 저장할 때는 parseKST(value).toISOString() */
export function toDateTimeLocalValue(date: Date | string): string {
  const { hours, minutes } = getKSTComponents(date);
  return `${getKSTDateString(date)}T${pad(hours)}:${pad(minutes)}`;
}

/** 날짜만 있는 조회 조건을 KST 하루의 시작/끝 시각으로 바꾼다. 시각이 있으면 그대로 둔다. */
export function toKSTRangeBound(value: string, edge: 'start' | 'end'): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const start = parseKST(value);
  if (Number.isNaN(start.getTime())) return value;
  return (edge === 'start' ? start : new Date(start.getTime() + 86_400_000 - 1)).toISOString();
}

/** 자료를 받은 때 표시용 "12월 31일 23:00". 서버와 브라우저가 항상 같은 글자를 만든다. */
export function formatKSTStamp(date: Date | string): string {
  const { month, day, hours, minutes } = getKSTComponents(date);
  return `${month}월 ${day}일 ${pad(hours)}:${pad(minutes)}`;
}
