import type { ScoringFormat } from '@/lib/constants/tournament';

export interface SetScore {
  p1: number;
  p2: number;
}

const isGames = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 99;

export const trimSets = (sets: SetScore[]) => sets.filter((set) => set.p1 !== 0 || set.p2 !== 0);

/** 점수가 승자와 맞는지 확인한다. 동호회마다 규칙이 달라 게임 수 자체는 제한하지 않는다. */
export function checkScore(sets: unknown, winner: 1 | 2, format: ScoringFormat): string | null {
  if (!Array.isArray(sets) || sets.length === 0) return '점수를 입력해주세요.';
  if (!sets.every((set) => isGames(set?.p1) && isGames(set?.p2))) return '점수는 0~99 사이의 숫자여야 합니다.';
  if (sets.some((set) => set.p1 === set.p2)) return '동점인 세트가 있습니다. 점수를 확인해주세요.';

  const p1Sets = sets.filter((set) => set.p1 > set.p2).length;
  const won = winner === 1 ? p1Sets : sets.length - p1Sets;
  const lost = sets.length - won;
  if (won <= lost) return '점수와 승자가 맞지 않습니다.';
  if (format === 'best_of_3') {
    if (won !== 2) return '3세트 매치는 두 세트를 먼저 이겨야 합니다.';
  } else if (sets.length !== 1) {
    return '한 세트만 입력할 수 있습니다.';
  }
  return null;
}
