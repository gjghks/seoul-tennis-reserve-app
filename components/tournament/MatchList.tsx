'use client';

import { useState } from 'react';
import { cn } from '@/lib/cn';
import type { BracketMatch, TournamentParticipant } from '@/lib/constants/tournament';
import { entryName } from '@/lib/tournament/entries';
import { currentRound, roundLabel, totalRounds } from '@/lib/tournament/rounds';
import { useTournamentStyles } from './useTournamentStyles';

interface MatchListProps {
  matches: BracketMatch[];
  participants: TournamentParticipant[];
  /** 있으면 두 참가자가 정해진 경기에 입력 버튼을 보여준다. */
  onScore?: (match: BracketMatch) => void;
}

/** 라운드별 경기 목록. 휴대폰에서 대진표 그림 대신 쓴다. */
export default function MatchList({ matches, participants, onScore }: MatchListProps) {
  const s = useTournamentStyles();
  const [picked, setPicked] = useState<number | null>(null);
  const total = totalRounds(matches);
  const round = picked ?? currentRound(matches);
  const names = new Map(participants.map((p) => [p.id, entryName(p)]));

  return (
    <div>
      <div className="flex gap-2 overflow-x-auto pb-3" role="group" aria-label="라운드 선택">
        {Array.from({ length: total }, (_, i) => i + 1).map((r) => (
          <button key={r} type="button" aria-pressed={r === round} onClick={() => setPicked(r)}
            className={cn('shrink-0', r === round ? s.primary : s.plain)}>
            {roundLabel(r, total)}
          </button>
        ))}
      </div>
      <ul className="space-y-3">
        {matches.filter((match) => match.round === round).map((match) => {
          const bye = match.status === 'bye';
          const ready = !bye && match.participant1_id && match.participant2_id;
          return (
            <li key={match.id} className={cn('p-3', s.row)}>
              <div className={cn('flex items-center justify-between text-xs mb-2', s.muted)}>
                <span>{match.match_number}경기{match.court_number ? ` · ${match.court_number}번 코트` : ''}</span>
                <span>{bye ? '부전승' : match.status === 'completed' ? '종료' : '대기'}</span>
              </div>
              {([['p1', match.participant1_id], ['p2', match.participant2_id]] as const).map(([side, id]) => {
                if (bye && !id) return null;
                const won = !!id && match.winner_id === id;
                return (
                  <div key={side} className="flex items-center justify-between gap-3 py-1">
                    <span className={cn('min-w-0 break-words', id ? (won ? s.title : s.text) : s.muted)}>
                      {id ? names.get(id) ?? '알 수 없음' : '미정'}
                      {won && !bye && <span aria-label="승리"> ✓</span>}
                    </span>
                    <span className={cn('flex gap-3 tabular-nums', won ? s.title : s.muted)}>
                      {match.score?.map((set, i) => <span key={i}>{set[side]}</span>)}
                    </span>
                  </div>
                );
              })}
              {match.status === 'completed' && !match.score && <p className={cn('text-xs', s.muted)}>점수 없이 승자만 정해진 경기</p>}
              {ready && onScore && (
                <button type="button" onClick={() => onScore(match)}
                  className={cn('mt-2 w-full', match.status === 'completed' ? s.plain : s.primary)}>
                  {match.status === 'completed' ? '결과 고치기' : '점수 입력'}
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
