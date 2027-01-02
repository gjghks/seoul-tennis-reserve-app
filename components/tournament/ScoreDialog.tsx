'use client';

import { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/cn';
import { SCORE_FIELD_CLASS } from '@/components/ui/scoreField';
import { useToast } from '@/contexts/ToastContext';
import type { BracketMatch, Tournament, TournamentParticipant } from '@/lib/constants/tournament';
import { entryName } from '@/lib/tournament/entries';
import { RequestError, tournamentRequest } from '@/lib/tournament/request';
import { checkScore, trimSets, type SetScore } from '@/lib/tournament/score';
import { useTournamentStyles } from './useTournamentStyles';

interface ScoreDialogProps {
  tournament: Tournament;
  match: BracketMatch;
  participants: TournamentParticipant[];
  onClose: () => void;
  onSaved: () => void;
}

export default function ScoreDialog({ tournament, match, participants, onClose, onSaved }: ScoreDialogProps) {
  const s = useTournamentStyles();
  const { showToast } = useToast();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [sets, setSets] = useState<SetScore[]>(() =>
    Array.from({ length: tournament.scoring_format === 'best_of_3' ? 3 : 1 }, (_, i) => match.score?.[i] ?? { p1: 0, p2: 0 }));
  const [noScore, setNoScore] = useState(match.status === 'completed' && !match.score);
  const [picked, setPicked] = useState<1 | 2 | null>(match.winner_id ? (match.winner_id === match.participant1_id ? 1 : 2) : null);
  const [problem, setProblem] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    dialogRef.current?.showModal();
  }, []);

  // 창을 바로 없애면 열었던 버튼으로 초점이 돌아가지 않는다. 닫히면 dialog의 onClose가 불린다.
  const close = () => dialogRef.current?.close();

  const nameOf = (id: string | null) => {
    const found = participants.find((p) => p.id === id);
    return found ? entryName(found) : '미정';
  };
  const names = { p1: nameOf(match.participant1_id), p2: nameOf(match.participant2_id) };
  const played = trimSets(sets);
  const lead = played.reduce((sum, set) => sum + Math.sign(set.p1 - set.p2), 0);
  const scored: 1 | 2 | null = lead > 0 ? 1 : lead < 0 ? 2 : null;
  const winner = noScore ? picked : scored;

  const change = (index: number, side: 'p1' | 'p2', value: number) =>
    setSets((prev) => prev.map((set, i) => (i === index ? { ...set, [side]: Math.min(99, Math.max(0, value || 0)) } : set)));

  const save = async (side: 1 | 2 | null, confirmed = false) => {
    if (side && !noScore) {
      const wrong = checkScore(played, side, tournament.scoring_format);
      if (wrong) return setProblem(wrong);
    }
    setProblem('');
    setSaving(true);
    try {
      await tournamentRequest(`/${tournament.id}/matches`, 'PUT', {
        match_id: match.id,
        winner_id: side && (side === 1 ? match.participant1_id : match.participant2_id),
        score: side && !noScore ? played : null,
        seen: { winner: match.winner_id, p1: match.participant1_id, p2: match.participant2_id },
        confirm: confirmed,
      });
      showToast(side ? '결과를 저장했습니다.' : '결과를 지웠습니다.', 'success');
      onSaved();
      close();
    } catch (error) {
      setSaving(false);
      if (error instanceof RequestError && error.code === 'downstream') {
        if (window.confirm(`${error.message} 계속할까요?`)) await save(side, true);
        return;
      }
      const message = error instanceof Error ? error.message : '저장하지 못했습니다.';
      setProblem(message);
      if (error instanceof RequestError && error.status === 409) {
        showToast(message, 'error');
        onSaved();
        close();
      }
    }
  };

  const submit = () => {
    if (winner) return save(winner);
    setProblem(noScore ? '승자를 선택해주세요.' : '승자가 정해지도록 점수를 입력해주세요.');
  };

  return (
    <dialog ref={dialogRef} onClose={onClose} aria-label="경기 결과 입력"
      className={cn('m-auto w-[calc(100%-2rem)] max-w-md max-h-[90vh] overflow-y-auto backdrop:bg-black/50', s.card)}>
      <h3 className={cn('text-lg mb-4', s.title)}>경기 결과 입력</h3>

      {noScore ? (
        <div className="grid gap-2" role="group" aria-label="승자 선택">
          {([1, 2] as const).map((side) => (
            <button key={side} type="button" aria-pressed={picked === side} onClick={() => setPicked(side)}
              className={picked === side ? s.primary : s.plain}>
              {names[`p${side}`]} 승리
            </button>
          ))}
        </div>
      ) : (
        <div className="space-y-4">
          {sets.map((set, index) => (
            <fieldset key={index} className={cn('p-3', s.row)}>
              {sets.length > 1 && <legend className={cn('px-1 text-xs', s.muted)}>{index + 1}세트</legend>}
              {(['p1', 'p2'] as const).map((side) => (
                <div key={side} className="flex items-center justify-between gap-2 py-1">
                  <span className={cn('min-w-0 break-words text-sm', s.text)}>{names[side]}</span>
                  <span className="flex shrink-0 items-center gap-1">
                    <button type="button" className={s.plain} aria-label={`${names[side]} ${index + 1}세트 1점 빼기`}
                      onClick={() => change(index, side, set[side] - 1)}>−</button>
                    <input type="number" inputMode="numeric" min={0} max={99} value={String(set[side])}
                      aria-label={`${names[side]} ${index + 1}세트 점수`}
                      // 휠을 굴리면 입력한 점수가 바뀌는 것을 막는다.
                      onWheel={(event) => event.currentTarget.blur()}
                      onFocus={(event) => event.target.select()}
                      onChange={(event) => change(index, side, Math.floor(Number(event.target.value)))}
                      className={cn('w-14 text-center', SCORE_FIELD_CLASS, s.input)} />
                    <button type="button" className={s.plain} aria-label={`${names[side]} ${index + 1}세트 1점 더하기`}
                      onClick={() => change(index, side, set[side] + 1)}>+</button>
                  </span>
                </div>
              ))}
            </fieldset>
          ))}
          <p className={cn('text-sm', s.muted)} aria-live="polite">
            {scored ? `승자: ${names[`p${scored}`]}` : '점수를 넣으면 승자가 정해집니다.'}
          </p>
        </div>
      )}

      <label className={cn('mt-4 flex min-h-11 items-center gap-2 text-sm', s.text)}>
        <input type="checkbox" checked={noScore} onChange={(event) => setNoScore(event.target.checked)} className="h-5 w-5" />
        점수 없이 승자만 저장 (기권 등)
      </label>

      {/* 토스트는 열린 창 뒤에 가려지므로 여기에 보여준다. */}
      {problem && <p role="alert" className={cn('mt-4', s.notice)}>{problem}</p>}

      <div className="mt-4 flex gap-2">
        <button type="button" onClick={close} disabled={saving} className={cn('flex-1', s.plain)}>닫기</button>
        <button type="button" onClick={submit} disabled={saving} className={cn('flex-[2]', s.primary)}>
          {saving ? '저장 중...' : '저장'}
        </button>
      </div>
      {match.status === 'completed' && (
        <button type="button" disabled={saving} onClick={() => save(null)} className={cn('mt-2 w-full', s.danger)}>
          이 경기 결과 지우기
        </button>
      )}
    </dialog>
  );
}
