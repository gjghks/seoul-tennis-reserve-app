'use client';

import { useMemo } from 'react';
import { useTheme } from '@/contexts/ThemeContext';
import { useThemeClass } from '@/lib/cn';
import { useInView } from '@/lib/hooks/useInView';
import type { BracketMatch, TournamentParticipant } from '@/lib/constants/tournament';
import { championId, roundLabel, totalRounds as countRounds } from '@/lib/tournament/rounds';
import MatchCard from './MatchCard';
import BracketConnector from './BracketConnector';

interface BracketViewProps {
  matches: BracketMatch[];
  participants: TournamentParticipant[];
}

const CARD_W = 200;
const CARD_H = 84;
const H_GAP = 80;
const BASE_V_GAP = 16;
const LEFT_PAD = 40;
const TOP_PAD = 48;

function calculateMatchPosition(
  round: number,
  matchIndex: number,
  firstRoundMatches: number
) {
  const x = (round - 1) * (CARD_W + H_GAP) + LEFT_PAD;

  const matchesInRound = firstRoundMatches / Math.pow(2, round - 1);
  const vSpacing = (CARD_H + BASE_V_GAP) * Math.pow(2, round - 1);
  const totalHeight = matchesInRound * vSpacing;
  const fullHeight = firstRoundMatches * (CARD_H + BASE_V_GAP);
  const startY = (fullHeight - totalHeight) / 2 + TOP_PAD;
  const y = startY + matchIndex * vSpacing + vSpacing / 2 - CARD_H / 2;

  return { x, y };
}

function buildWinnerPath(matches: BracketMatch[], champion: string): Set<string> {
  return new Set(matches.filter((m) => m.winner_id === champion).map((m) => m.id));
}

function buildConnectorKey(fromId: string, toId: string): string {
  return `${fromId}->${toId}`;
}

export default function BracketView({ matches, participants }: BracketViewProps) {
  const totalRounds = countRounds(matches);
  const champion = championId(matches);
  const { isNeoBrutalism } = useTheme();
  const themeClass = useThemeClass();
  const { ref: bracketRef, inView } = useInView({ threshold: 0.05 });

  const firstRoundMatches = useMemo(() => {
    const round1 = matches.filter((m) => m.round === 1);
    return round1.length > 0 ? round1.length : Math.pow(2, totalRounds - 1);
  }, [matches, totalRounds]);

  const winnerMatchIds = useMemo(() => {
    if (!champion) return new Set<string>();
    return buildWinnerPath(matches, champion);
  }, [matches, champion]);

  const { positions, svgWidth, svgHeight } = useMemo(() => {
    const posMap = new Map<string, { x: number; y: number }>();

    for (const m of matches) {
      const matchIndex = m.match_number - 1;
      const pos = calculateMatchPosition(m.round, matchIndex, firstRoundMatches);
      posMap.set(m.id, pos);
    }

    const w = totalRounds * (CARD_W + H_GAP) + LEFT_PAD + 40;
    const h = firstRoundMatches * (CARD_H + BASE_V_GAP) + TOP_PAD + 40;

    return { positions: posMap, svgWidth: w, svgHeight: h };
  }, [matches, totalRounds, firstRoundMatches]);

  const connectors = useMemo(() => {
    const result: Array<{
      key: string;
      fromPosition: { x: number; y: number; width: number; height: number };
      toPosition: { x: number; y: number; height: number };
      isWinnerPath: boolean;
      roundIndex: number;
    }> = [];

    for (const m of matches) {
      if (!m.next_match_id) continue;
      const fromPos = positions.get(m.id);
      const toPos = positions.get(m.next_match_id);
      if (!fromPos || !toPos) continue;

      const isWinner =
        champion !== null &&
        winnerMatchIds.has(m.id) &&
        winnerMatchIds.has(m.next_match_id);

      result.push({
        key: buildConnectorKey(m.id, m.next_match_id),
        fromPosition: { ...fromPos, width: CARD_W, height: CARD_H },
        toPosition: { ...toPos, height: CARD_H },
        isWinnerPath: isWinner,
        roundIndex: m.round - 1,
      });
    }

    // 나중에 그린 선이 위에 놓이므로 우승자의 선을 마지막에 그린다.
    return result.sort((a, b) => Number(a.isWinnerPath) - Number(b.isWinnerPath));
  }, [matches, positions, champion, winnerMatchIds]);

  const roundHeaders = useMemo(() => {
    const headers: Array<{ round: number; label: string; x: number }> = [];
    for (let r = 1; r <= totalRounds; r++) {
      const x = (r - 1) * (CARD_W + H_GAP) + LEFT_PAD + CARD_W / 2;
      headers.push({ round: r, label: roundLabel(r, totalRounds), x });
    }
    return headers;
  }, [totalRounds]);

  return (
    <div className="space-y-3">
      <div
        ref={bracketRef}
        className={`overflow-x-auto ${themeClass(
          'rounded-[5px] border-2 border-black dark:border-[#f1f3f8] bg-gray-50 dark:bg-slate-900 shadow-[4px_4px_0px_0px_#000] dark:shadow-[4px_4px_0px_0px_#f1f3f8]',
          'rounded-xl border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 shadow-sm'
        )}`}
        style={{ WebkitOverflowScrolling: 'touch' }}
      >
        <svg
          width={svgWidth}
          height={svgHeight}
          viewBox={`0 0 ${svgWidth} ${svgHeight}`}
          className="max-w-none"
          aria-label="토너먼트 대진표"
        >
          {inView &&
            roundHeaders.map((header) => (
              <text
                key={`round-header-${header.round}`}
                x={header.x}
                y={28}
                textAnchor="middle"
                className={isNeoBrutalism ? 'fill-black dark:fill-slate-100' : 'fill-gray-500 dark:fill-slate-400'}
                fontSize="13"
                fontWeight={isNeoBrutalism ? '900' : '600'}
              >
                {header.label}
              </text>
            ))}

          {inView &&
            connectors.map((conn) => (
              <BracketConnector
                key={conn.key}
                fromPosition={conn.fromPosition}
                toPosition={conn.toPosition}
                isWinnerPath={conn.isWinnerPath}
                animationDelay={0}
                roundIndex={conn.roundIndex}
              />
            ))}

          {inView &&
            matches.map((match) => {
              const pos = positions.get(match.id);
              if (!pos) return null;

              const isChampionMatch = match.round === totalRounds && match.status === 'completed';
              const cardDelay = (match.round - 1) * 0.15 + (match.match_number - 1) * 0.05;

              return (
                <MatchCard
                  key={match.id}
                  match={match}
                  position={pos}
                  width={CARD_W}
                  height={CARD_H}
                  animationDelay={cardDelay}
                  isChampionMatch={isChampionMatch}
                  participants={participants}
                />
              );
            })}

        </svg>
      </div>
    </div>
  );
}
