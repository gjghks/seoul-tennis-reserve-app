import type { BracketMatch } from '@/lib/constants/tournament';

export function roundLabel(round: number, totalRounds: number): string {
  return round === totalRounds ? '결승' : `${2 ** (totalRounds - round + 1)}강`;
}

export const totalRounds = (matches: BracketMatch[]) => Math.max(0, ...matches.map((match) => match.round));

/** 아직 끝나지 않은 가장 이른 라운드. 모두 끝났으면 결승. */
export function currentRound(matches: BracketMatch[]): number {
  const open = matches.filter((match) => match.status === 'pending').map((match) => match.round);
  return open.length ? Math.min(...open) : totalRounds(matches);
}

export const championId = (matches: BracketMatch[]) =>
  matches.find((match) => match.round === totalRounds(matches))?.winner_id ?? null;
