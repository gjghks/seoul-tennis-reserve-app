/** 달력에 있는 YYYY-MM-DD 날짜인지. 연도가 여섯 자리인 값('202701-10-02')이나 2월 30일은 받지 않는다. */
export function isRealDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(value);
}
