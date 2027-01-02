import type { MatchPost } from '@/lib/constants/matching';

/** 카드와 상세 화면에서 실력 뒤에 붙이는 NTRP 조건. 한쪽만 정한 글도 보여준다. */
export function ntrpRange({ ntrp_min: min, ntrp_max: max }: Pick<MatchPost, 'ntrp_min' | 'ntrp_max'>): string {
  if (min && max) return ` (NTRP ${min}-${max})`;
  if (min) return ` (NTRP ${min} 이상)`;
  if (max) return ` (NTRP ${max} 이하)`;
  return '';
}
