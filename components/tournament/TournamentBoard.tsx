'use client';

import { useState, type ReactNode } from 'react';
import dynamic from 'next/dynamic';
import { cn } from '@/lib/cn';
import { formatKST } from '@/lib/date';
import {
  SCORING_FORMAT_LABELS,
  TOURNAMENT_MATCH_TYPE_LABELS,
  type BracketMatch,
  type SharedTournament,
} from '@/lib/constants/tournament';
import { entryName, entryUnit } from '@/lib/tournament/entries';
import { championId } from '@/lib/tournament/rounds';
import { retryImport } from '@/lib/utils/retryImport';
import MatchList from './MatchList';
import TournamentStatusBadge from './TournamentStatusBadge';
import { useTournamentStyles } from './useTournamentStyles';

const BracketView = dynamic(() => retryImport(() => import('./BracketView')), { ssr: false });

interface TournamentBoardProps extends SharedTournament {
  onScore?: (match: BracketMatch) => void;
  /** 제목 아래에 놓을 공유 버튼. */
  actions?: ReactNode;
  /** 대진표 위에 놓을 주최자 도구. */
  children?: ReactNode;
}

/** 주최자와 공유 링크로 온 사람이 함께 보는 대회 화면. */
export default function TournamentBoard({ tournament, participants, matches, onScore, actions, children }: TournamentBoardProps) {
  const s = useTournamentStyles();
  const [view, setView] = useState<'list' | 'bracket'>('list');
  const champion = participants.find((p) => p.id === championId(matches));
  const place = [tournament.district, tournament.location, tournament.court_name].filter(Boolean).join(' · ');
  const unit = participants.some((p) => p.partner_name) ? '팀' : entryUnit(tournament.match_type);

  const facts = [
    ['날짜', tournament.play_date ? formatKST(tournament.play_date, { year: 'numeric', month: 'long', day: 'numeric', weekday: 'short' }) : '미정'],
    ['장소', place || '미정'],
    ['경기', `${TOURNAMENT_MATCH_TYPE_LABELS[tournament.match_type]} · 토너먼트`],
    ['스코어', `${SCORING_FORMAT_LABELS[tournament.scoring_format]}${tournament.no_ad_scoring ? ' · 노애드' : ''}`],
  ];

  return (
    <>
      <section className={s.card}>
        <TournamentStatusBadge status={tournament.status} />
        <h1 className={cn('mt-2 text-2xl break-words', s.title)}>{tournament.title}</h1>
        {tournament.description && <p className={cn('mt-2 text-sm whitespace-pre-wrap break-words', s.text)}>{tournament.description}</p>}
        <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
          {facts.map(([label, value]) => (
            <div key={label} className="contents">
              <dt className={s.muted}>{label}</dt>
              <dd className={cn('min-w-0 break-words', s.text)}>{value}</dd>
            </div>
          ))}
        </dl>
        {actions && <div className="mt-4 flex flex-wrap items-center gap-2">{actions}</div>}
      </section>

      {champion && (
        <section className={cn('text-center', s.card)}>
          <p className={cn('text-sm', s.muted)}>🏆 우승</p>
          <p className={cn('mt-1 text-2xl break-words', s.title)}>{entryName(champion)}</p>
        </section>
      )}

      {children}

      {matches.length > 0 ? (
        <section className={s.card}>
          <div className="mb-4 flex items-center justify-between gap-2">
            <h2 className={cn('text-lg', s.title)}>대진표</h2>
            <button type="button" className={s.plain} onClick={() => setView(view === 'list' ? 'bracket' : 'list')}>
              {view === 'list' ? '그림으로 보기' : '목록으로 보기'}
            </button>
          </div>
          {view === 'list'
            ? <MatchList matches={matches} participants={participants} onScore={onScore} />
            : <BracketView matches={matches} participants={participants} />}
        </section>
      ) : (
        <section className={s.card}>
          <h2 className={cn('mb-3 text-lg', s.title)}>참가자 ({participants.length}{unit})</h2>
          {participants.length === 0
            ? <p className={s.muted}>아직 등록한 참가자가 없습니다.</p>
            : <p className={cn('break-words', s.text)}>{participants.map(entryName).join(', ')}</p>}
          <p className={cn('mt-3 text-sm', s.muted)}>대진표는 추첨이 끝나면 나옵니다.</p>
        </section>
      )}
    </>
  );
}
