/** 자외선 지수(0~11+)의 단계 이름. */
export function resolveUvLabel(value: number): string {
  if (value >= 11) return '위험';
  if (value >= 8) return '매우높음';
  if (value >= 6) return '높음';
  if (value >= 3) return '보통';
  return '낮음';
}
