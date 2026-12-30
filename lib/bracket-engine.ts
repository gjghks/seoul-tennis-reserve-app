export interface BracketEntry {
  id: string;
  seed?: number | null;
}

export interface GeneratedMatch {
  id: string;
  round: number;
  matchNumber: number;
  participant1Id: string | null;
  participant2Id: string | null;
  winnerId: string | null;
  status: 'pending' | 'bye';
  nextMatchId: string | null;
}

/** 표준 시드 배치 순서. 8이면 1-8, 4-5, 2-7, 3-6. */
function seedOrder(size: number): number[] {
  let order = [1];
  while (order.length < size) {
    const sum = order.length * 2 + 1;
    order = order.flatMap((seed) => [seed, sum - seed]);
  }
  return order;
}

function shuffle<T>(items: T[]): T[] {
  const copied = [...items];
  for (let i = copied.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copied[i], copied[j]] = [copied[j], copied[i]];
  }
  return copied;
}

/**
 * 모든 참가자에게 순위를 매겨 표준 시드 자리에 놓는다. 빈자리는 항상 맨 아래 순위라
 * 부전승은 1라운드에만 생기고, 상대가 모두 빈 경기는 나오지 않는다.
 */
export function generateSingleEliminationBracket(
  entries: BracketEntry[],
  drawType: 'random' | 'seeded'
): { matches: GeneratedMatch[]; totalRounds: number } {
  if (entries.length < 2) return { matches: [], totalRounds: 0 };

  const shuffled = shuffle(entries);
  const ranked = drawType === 'seeded'
    ? shuffled.sort((a, b) => (a.seed ?? Infinity) === (b.seed ?? Infinity) ? 0 : (a.seed ?? Infinity) - (b.seed ?? Infinity))
    : shuffled;

  const totalRounds = Math.ceil(Math.log2(entries.length));
  const slots = seedOrder(2 ** totalRounds).map((rank) => ranked[rank - 1]?.id ?? null);

  const rounds = Array.from({ length: totalRounds }, (_, r) =>
    Array.from({ length: 2 ** (totalRounds - r - 1) }, (): string => crypto.randomUUID()));
  const matches: GeneratedMatch[] = rounds.flatMap((ids, r) => ids.map((id, i) => ({
    id,
    round: r + 1,
    matchNumber: i + 1,
    participant1Id: r === 0 ? slots[i * 2] : null,
    participant2Id: r === 0 ? slots[i * 2 + 1] : null,
    winnerId: null,
    status: 'pending',
    nextMatchId: rounds[r + 1]?.[Math.floor(i / 2)] ?? null,
  })));

  for (const match of matches) {
    if (match.round > 1) break;
    if (match.participant1Id && match.participant2Id) continue;
    match.status = 'bye';
    match.winnerId = match.participant1Id ?? match.participant2Id;
    const next = matches.find((m) => m.id === match.nextMatchId);
    if (next) next[match.matchNumber % 2 === 1 ? 'participant1Id' : 'participant2Id'] = match.winnerId;
  }

  return { matches, totalRounds };
}

/** 잡복: 이름을 섞어 두 명씩 묶는다. */
export function pairPlayers(names: string[]): [string, string][] {
  if (names.length % 2 !== 0) throw new Error('pairPlayers needs an even number of players');
  const shuffled = shuffle(names);
  return Array.from({ length: names.length / 2 }, (_, i) => [shuffled[i * 2], shuffled[i * 2 + 1]]);
}
