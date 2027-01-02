'use client';

import { useState } from 'react';
import { cn } from '@/lib/cn';
import { useToast } from '@/contexts/ToastContext';
import type { Tournament, TournamentParticipant } from '@/lib/constants/tournament';
import { entryLimit, entryName, entryUnit, isTeamEntry, parseEntries, type EntryInput } from '@/lib/tournament/entries';
import { tournamentRequest } from '@/lib/tournament/request';
import { useTournamentStyles } from './useTournamentStyles';

interface Row extends EntryInput {
  key: string;
  seed_number: number | null;
}

interface ParticipantEditorProps {
  tournament: Tournament;
  participants: TournamentParticipant[];
  hasDraw: boolean;
  onSaved: () => Promise<unknown>;
  /** 아직 추가하지 않은 이름. 저장하면 이 화면이 새로 만들어지므로 바깥에서 보관한다. */
  text: string;
  onTextChange: (text: string) => void;
}

/** 저장한 잡복 팀은 다시 한 사람씩 보여준다. 짝은 추첨할 때 새로 뽑는다. */
const toRows = (participants: TournamentParticipant[], tournament: Tournament): Row[] =>
  tournament.match_type === 'random_doubles'
    ? participants.flatMap((p) => [p.name, p.partner_name].flatMap((name, i) =>
        name ? [{ key: `${p.id}-${i}`, name, partner_name: null, seed_number: null }] : []))
    : participants.map((p) => ({ key: p.id, name: p.name, partner_name: p.partner_name, seed_number: p.seed_number }));

export default function ParticipantEditor({ tournament, participants, hasDraw, onSaved, text, onTextChange }: ParticipantEditorProps) {
  const s = useTournamentStyles();
  const { showToast } = useToast();
  const [rows, setRows] = useState<Row[]>(() => toRows(participants, tournament));
  const [saving, setSaving] = useState(false);

  const team = isTeamEntry(tournament.match_type);
  const mixed = tournament.match_type === 'random_doubles';
  const unit = entryUnit(tournament.match_type);
  const limit = entryLimit(tournament.match_type, tournament.max_participants);

  const save = async (next: Row[]) => {
    if (next.length > limit) {
      showToast(`최대 ${limit}${unit}까지 등록할 수 있습니다. 지금 ${next.length}${unit}입니다.`, 'error');
      return false;
    }
    if (hasDraw && !window.confirm('참가자를 바꾸면 지금 대진표가 지워집니다. 계속할까요?')) return false;
    const previous = rows;
    setRows(next);
    setSaving(true);
    try {
      await tournamentRequest(`/${tournament.id}/participants`, 'PUT', {
        version: tournament.updated_at,
        participants: next.map(({ name, partner_name, seed_number }) => ({ name, partner_name, seed_number })),
      });
      await onSaved();
      return true;
    } catch (error) {
      setRows(previous);
      showToast(error instanceof Error ? error.message : '저장하지 못했습니다.', 'error');
      await onSaved();
      return false;
    } finally {
      setSaving(false);
    }
  };

  const add = async () => {
    const { entries, error } = parseEntries(text, tournament.match_type);
    if (error || entries.length === 0) {
      showToast(error ?? '참가자 이름을 입력해주세요.', 'error');
      return;
    }
    const added = entries.map((entry) => ({ ...entry, key: crypto.randomUUID(), seed_number: null }));
    if (await save([...rows, ...added])) {
      onTextChange('');
      showToast(`${added.length}${unit}을 추가했습니다.`, 'success');
    }
  };

  const setSeed = (row: Row, value: string) => {
    const seed_number = value ? Number(value) : null;
    // 같은 번호를 쓰던 참가자가 있으면 서로 바꾼다.
    save(rows.map((r) => (r.key === row.key ? { ...r, seed_number }
      : seed_number !== null && r.seed_number === seed_number ? { ...r, seed_number: row.seed_number } : r)));
  };

  return (
    <div className="space-y-4">
      <div>
        <label htmlFor="entries" className={cn('block mb-1 text-sm', s.title)}>
          참가자 추가 ({rows.length}/{limit}{unit})
        </label>
        <p className={cn('mb-2 text-sm', s.muted)}>
          {team ? '한 줄에 한 팀씩 "이름/파트너"로 적어주세요.' : '한 줄에 한 명씩 적어주세요.'}
          {mixed && ' 짝은 추첨할 때 뽑습니다.'}
        </p>
        <textarea id="entries" value={text} disabled={saving} onChange={(event) => onTextChange(event.target.value)} rows={5}
          placeholder={team ? '홍길동/김철수\n이영희/박민수' : '홍길동\n김철수\n이영희'}
          className={cn('w-full resize-y disabled:opacity-60', s.input)} />
        <button type="button" onClick={add} disabled={saving} className={cn('mt-2 w-full', s.primary)}>
          {saving ? '저장 중...' : '추가'}
        </button>
      </div>

      {rows.length > 0 && (
        <ul className="space-y-2">
          {rows.map((row) => (
            <li key={row.key} className={cn('flex flex-wrap items-center gap-2 px-3 py-2', s.row)}>
              <span className={cn('min-w-0 flex-1 break-words max-[359px]:basis-full', s.text)}>{entryName(row)}</span>
              {!mixed && (
                <select value={row.seed_number ?? ''} disabled={saving} aria-label={`${entryName(row)} 시드`}
                  onChange={(event) => setSeed(row, event.target.value)} className={cn('w-32 shrink-0', s.input)}>
                  <option value="">시드 없음</option>
                  {Array.from({ length: Math.max(rows.length, row.seed_number ?? 0) }, (_, i) => i + 1).map((n) => (
                    <option key={n} value={n}>{n}번 시드</option>
                  ))}
                </select>
              )}
              <button type="button" disabled={saving} aria-label={`${entryName(row)} 삭제`}
                onClick={() => save(rows.filter((r) => r.key !== row.key))} className={cn('shrink-0', s.danger)}>
                삭제
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
