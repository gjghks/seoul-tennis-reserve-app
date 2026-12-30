import { describe, expect, it } from 'vitest';
import { generateSingleEliminationBracket, pairPlayers } from './bracket-engine';

const entries = (n: number, seeds = 0) =>
  Array.from({ length: n }, (_, i) => ({ id: `p${i + 1}`, seed: i < seeds ? i + 1 : null }));
const sizes = Array.from({ length: 31 }, (_, i) => i + 2);

describe('generateSingleEliminationBracket', () => {
  it.each(sizes)('%i entries: everyone plays, no empty match, no champion before the final', (n) => {
    for (const drawType of ['random', 'seeded'] as const) {
      for (const seeds of [0, 2, n]) {
        const { matches, totalRounds } = generateSingleEliminationBracket(entries(n, seeds), drawType);
        const first = matches.filter((m) => m.round === 1);
        const placed = first.flatMap((m) => [m.participant1Id, m.participant2Id]).filter(Boolean);
        expect(placed.length).toBe(n);
        expect(new Set(placed).size).toBe(n);
        expect(first.every((m) => m.participant1Id || m.participant2Id)).toBe(true);
        expect(matches.filter((m) => m.status !== 'bye')).toHaveLength(n - 1);
        expect(matches.filter((m) => m.round > 1).every((m) => m.status === 'pending' && !m.winnerId)).toBe(true);
        expect(matches.filter((m) => !m.nextMatchId)).toEqual(matches.filter((m) => m.round === totalRounds));

        // Play it out: exactly one champion and nobody left waiting.
        const byId = new Map(matches.map((m) => [m.id, { ...m }]));
        for (const { id } of matches) {
          const m = byId.get(id)!;
          if (m.status === 'bye') continue;
          expect(m.participant1Id && m.participant2Id).toBeTruthy();
          const next = m.nextMatchId ? byId.get(m.nextMatchId)! : null;
          if (next) next[m.matchNumber % 2 === 1 ? 'participant1Id' : 'participant2Id'] = m.participant1Id;
        }
      }
    }
  });

  it('gives byes to the top seeds and keeps seeds 1 and 2 apart until the final', () => {
    const { matches } = generateSingleEliminationBracket(entries(6, 6), 'seeded');
    expect(matches.filter((m) => m.status === 'bye').map((m) => m.winnerId).sort()).toEqual(['p1', 'p2']);
    const semis = matches.filter((m) => m.round === 2);
    const withSeed = (id: string) => semis.find((m) => m.participant1Id === id || m.participant2Id === id)!.id;
    expect(withSeed('p1')).not.toBe(withSeed('p2'));
  });

  it('keeps an entry whose seed is larger than the field', () => {
    const { matches } = generateSingleEliminationBracket(
      [{ id: 'a', seed: 1 }, { id: 'b', seed: 2 }, { id: 'c', seed: 3 }, { id: 'd', seed: 9 }], 'seeded');
    expect(matches.flatMap((m) => [m.participant1Id, m.participant2Id])).toContain('d');
  });

  it('ignores seeds in a random draw', () => {
    const tops = new Set(Array.from({ length: 60 }, () =>
      generateSingleEliminationBracket(entries(8, 8), 'random').matches[0].participant1Id));
    expect(tops.size).toBeGreaterThan(1);
  });

  it('returns nothing for fewer than two entries', () => {
    expect(generateSingleEliminationBracket(entries(1), 'random').matches).toEqual([]);
  });
});

describe('pairPlayers', () => {
  it('puts every player in exactly one team', () => {
    const names = ['가', '나', '다', '라', '가', '바'];
    const teams = pairPlayers(names);
    expect(teams).toHaveLength(3);
    expect(teams.flat().sort()).toEqual([...names].sort());
  });
  it('rejects an odd number of players', () => {
    expect(() => pairPlayers(['가', '나', '다'])).toThrow();
  });
});
