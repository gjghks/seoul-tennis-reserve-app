'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import useSWR from 'swr';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { cn } from '@/lib/cn';
import KakaoShareButton from '@/components/ui/KakaoShareButton';
import ShareButton from '@/components/ui/ShareButton';
import Spinner from '@/components/ui/Spinner';
import type { BracketMatch, OwnedTournament } from '@/lib/constants/tournament';
import { tournamentRequest } from '@/lib/tournament/request';
import ParticipantEditor from './ParticipantEditor';
import ScoreDialog from './ScoreDialog';
import TournamentBoard from './TournamentBoard';
import TournamentLoadError from './TournamentLoadError';
import { useTournamentStyles } from './useTournamentStyles';

/** 주최자 화면. 다른 사람은 공유 링크로만 볼 수 있다. */
export default function TournamentDetail({ id }: { id: string }) {
  const { user, loading: authLoading } = useAuth();
  const s = useTournamentStyles();
  const { showToast } = useToast();
  const router = useRouter();
  const [scoring, setScoring] = useState<BracketMatch | null>(null);
  const [editing, setEditing] = useState(false);
  const [entryText, setEntryText] = useState('');
  const [busy, setBusy] = useState(false);

  const { data, error, isValidating, mutate } = useSWR<OwnedTournament>(user ? `/${id}` : null, (path: string) => tournamentRequest<OwnedTournament>(path));

  const page = cn('min-h-screen py-6', s.t('bg-nb-bg', 'bg-gray-50 dark:bg-slate-900'));

  if (!authLoading && !user) {
    return (
      <div className={cn(page, 'px-4 text-center')}>
        <p className={cn('mt-16 mb-4', s.text)}>만든 사람만 볼 수 있는 화면입니다. 참가자라면 주최자에게 공유 링크를 받아주세요.</p>
        <Link href={`/login?redirect=/tournaments/${id}`} className={cn('inline-block', s.primary)}>로그인</Link>
      </div>
    );
  }
  if (error && !data) {
    return (
      <div className={cn(page, 'px-4')}>
        <div className="mx-auto mt-10 max-w-2xl">
          <TournamentLoadError error={error} path={`/tournaments/${id}`} isRetrying={isValidating} onRetry={() => { void mutate(); }} />
        </div>
      </div>
    );
  }
  if (!data) {
    return <div className={cn(page, 'flex justify-center pt-28')}><Spinner size="md" /></div>;
  }

  const { tournament, participants, matches, share_token } = data;
  const hasDraw = matches.length > 0;
  const hasResults = matches.some((match) => match.status === 'completed');
  const cancelled = tournament.status === 'cancelled';
  const canEditEntries = !cancelled && !hasResults;
  const shareUrl = share_token ? `${window.location.origin}/tournaments/share/${share_token}` : null;

  const run = async (action: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try {
      await action();
      showToast(done, 'success');
      await mutate();
    } catch (failure) {
      showToast(failure instanceof Error ? failure.message : '처리하지 못했습니다.', 'error');
      await mutate();
    } finally {
      setBusy(false);
    }
  };

  const draw = async (draw_type: 'random' | 'seeded') => {
    if ((!hasDraw || editing) && entryText.trim()) {
      showToast('아직 추가하지 않은 이름이 있습니다. 추가를 누르거나 지운 뒤 추첨해주세요.', 'error');
      return;
    }
    if (hasDraw && !window.confirm('지금 대진표를 지우고 다시 추첨할까요?')) return;
    await run(() => tournamentRequest(`/${id}/draw`, 'POST', { draw_type, version: tournament.updated_at }), '추첨했습니다.');
    setEditing(false);
  };

  const renewLink = async () => {
    if (share_token && !window.confirm('새 링크를 만들면 이미 보낸 링크는 열리지 않습니다. 계속할까요?')) return;
    await run(() => tournamentRequest(`/${id}/share`, 'POST'), '새 링크를 만들었습니다.');
  };

  const cancel = async () => {
    if (!window.confirm('대회를 취소할까요? 나중에 되돌릴 수 있습니다.')) return;
    await run(() => tournamentRequest(`/${id}`, 'PUT', { action: 'cancel' }), '대회를 취소했습니다.');
  };

  const remove = async () => {
    if (!window.confirm('대회와 참가자, 경기 결과를 모두 삭제할까요? 되돌릴 수 없습니다.')) return;
    setBusy(true);
    try {
      await tournamentRequest(`/${id}`, 'DELETE');
      showToast('대회를 삭제했습니다.', 'success');
      router.push('/tournaments');
    } catch (failure) {
      showToast(failure instanceof Error ? failure.message : '삭제하지 못했습니다.', 'error');
      setBusy(false);
    }
  };

  return (
    <div className={page}>
      <div className="container mx-auto max-w-4xl space-y-4 px-4">
        <Link href="/tournaments" className={cn('inline-block py-2', s.text)}>← 목록으로</Link>

        <TournamentBoard
          tournament={tournament}
          participants={participants}
          matches={matches}
          onScore={cancelled ? undefined : setScoring}
          actions={shareUrl ? (
            <>
              <ShareButton title={tournament.title} text="대진표와 경기 결과를 확인해보세요" url={shareUrl} showLabel />
              <KakaoShareButton title={tournament.title} description="대진표와 경기 결과를 확인해보세요" url={shareUrl} buttonTitle="대진표 보기" />
              <p className={cn('w-full text-sm', s.muted)}>링크를 받은 사람은 로그인 없이 참가자 이름과 결과를 볼 수 있습니다.</p>
            </>
          ) : undefined}
        >
          {canEditEntries && (
            <section className={cn('space-y-4', s.card)}>
              {hasDraw && !editing ? (
                <>
                  <h2 className={cn('text-lg', s.title)}>경기 시작 전</h2>
                  <p className={cn('text-sm', s.muted)}>첫 결과를 넣기 전까지 다시 추첨하거나 참가자를 바꿀 수 있습니다.</p>
                  <button type="button" onClick={() => setEditing(true)} disabled={busy} className={cn('w-full', s.plain)}>참가자 바꾸기</button>
                </>
              ) : (
                <ParticipantEditor key={tournament.updated_at} tournament={tournament} participants={participants}
                  hasDraw={hasDraw} onSaved={() => mutate()} text={entryText} onTextChange={setEntryText} />
              )}
              <DrawButtons busy={busy} count={participants.length} hasDraw={hasDraw} mixed={tournament.match_type === 'random_doubles'}
                seeds={participants.some((p) => p.seed_number !== null)} onDraw={draw} />
            </section>
          )}
        </TournamentBoard>

        <section className={s.card}>
          <h2 className={cn('mb-3 text-lg', s.title)}>대회 관리</h2>
          <div className="grid grid-cols-2 gap-2">
            <Link href={`/tournaments/${id}/edit`} className={cn('flex items-center justify-center', s.plain)}>정보 수정</Link>
            <button type="button" onClick={renewLink} disabled={busy} className={s.plain}>{share_token ? '공유 링크 바꾸기' : '공유 링크 만들기'}</button>
            {cancelled
              ? <button type="button" disabled={busy} className={s.plain}
                  onClick={() => run(() => tournamentRequest(`/${id}`, 'PUT', { action: 'restore' }), '대회를 되돌렸습니다.')}>취소 되돌리기</button>
              : tournament.status !== 'completed' && <button type="button" onClick={cancel} disabled={busy} className={s.plain}>대회 취소</button>}
            <button type="button" onClick={remove} disabled={busy} className={s.danger}>삭제</button>
          </div>
        </section>
      </div>

      {scoring && (
        <ScoreDialog key={scoring.id} tournament={tournament} match={scoring} participants={participants}
          onClose={() => setScoring((now) => (now?.id === scoring.id ? null : now))} onSaved={() => mutate()} />
      )}
    </div>
  );
}

function DrawButtons({ busy, count, hasDraw, mixed, seeds, onDraw }: {
  busy: boolean;
  count: number;
  hasDraw: boolean;
  mixed: boolean;
  seeds: boolean;
  onDraw: (type: 'random' | 'seeded') => void;
}) {
  const s = useTournamentStyles();
  // 추첨한 잡복은 팀 단위라 2팀이면 다시 추첨할 수 있다.
  if (count < (mixed && !hasDraw ? 4 : 2)) return <p className={s.notice}>{mixed ? '참가자를 4명 이상 짝수로' : '참가자를 2명(팀) 이상'} 등록하면 추첨할 수 있습니다.</p>;
  const verb = hasDraw ? '다시 추첨' : '추첨';
  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <button type="button" disabled={busy} onClick={() => onDraw('random')} className={cn('flex-1', s.primary)}>
          {mixed ? `짝과 대진 ${verb}` : `무작위 ${verb}`}
        </button>
        {seeds && <button type="button" disabled={busy} onClick={() => onDraw('seeded')} className={cn('flex-1', s.primary)}>시드로 {verb}</button>}
      </div>
      <p className={cn('text-sm', s.muted)}>인원이 4·8·16·32로 맞지 않으면 첫 라운드에 부전승이 들어갑니다.</p>
    </div>
  );
}
