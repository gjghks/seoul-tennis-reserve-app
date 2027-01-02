'use client';

import { useAuth } from '@/contexts/AuthContext';
import { useThemeClass, cn } from '@/lib/cn';
import { useToast } from '@/contexts/ToastContext';
import { useMatchingPost } from '@/lib/hooks/useMatchingPost';
import { useRefreshLists } from '@/lib/hooks/useRefreshLists';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import ProfileGate from '@/components/profile/ProfileGate';
import LoginPrompt from '@/components/auth/LoginPrompt';
import DetailLoadError from '@/components/ui/DetailLoadError';
import LoadError from '@/components/ui/LoadError';
import Skeleton from '@/components/ui/Skeleton';
import { 
  MATCH_POST_STATUS_LABELS, 
  MATCH_SKILL_FILTER_LABELS,
  APPLICATION_STATUS_LABELS 
} from '@/lib/constants/matching';
import { MATCH_TYPE_LABELS } from '@/lib/constants/tennis';
import { CONTACT_TYPE_LABELS } from '@/lib/constants/transfers';
import { isNotFound } from '@/lib/fetchJson';
import { getKSTComponents, getKSTDateString } from '@/lib/date';
import { hasStarted } from '@/lib/playTime';
import { sendJson } from '@/lib/utils/sendJson';
import { ntrpRange } from './ntrpRange';

export default function MatchingPostDetail({ id }: { id: string }) {
  const { user } = useAuth();
  const themeClass = useThemeClass();
  const { showToast } = useToast();
  const router = useRouter();
  const { post, isLoading, isValidating, error, mutate } = useMatchingPost(id);
  const refreshLists = useRefreshLists();
  
  const [showLogin, setShowLogin] = useState(false);
  const [applyMessage, setApplyMessage] = useState('');
  const [isApplying, setIsApplying] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);
  const [isDeciding, setIsDeciding] = useState(false);

  if (isLoading) {
    return (
      <div className={cn('min-h-screen py-8', themeClass('bg-nb-bg', 'bg-gray-50 dark:bg-slate-900'))}>
        <div className="container mx-auto px-4 max-w-2xl">
          <Skeleton className="w-full h-12 mb-4" />
          <Skeleton className="w-full h-[400px] mb-4" />
        </div>
      </div>
    );
  }

  if (!post || isNotFound(error)) {
    return (
      <div className={cn('min-h-screen', themeClass('bg-nb-bg', 'bg-gray-50 dark:bg-slate-900'))}>
        <DetailLoadError what="모집글을" error={error} isRetrying={isValidating} onRetry={() => { void mutate(); }} listHref="/matching" />
      </div>
    );
  }

  const isAuthor = user?.id === post.author_id;
  const isFull = post.accepted_count >= post.max_participants;
  const canAccept = post.status === 'open' || post.status === 'closed';
  const isPast = post.play_date < getKSTDateString() || hasStarted(post.play_date, post.play_time_start);

  const myStatus = post.my_application_status;
  const endedText = post.status === 'cancelled' ? '작성자가 모집을 취소했습니다.'
    : post.status === 'completed' || isPast ? '이미 끝난 모집입니다.' : null;
  const myResult = myStatus === 'accepted'
    ? { title: '신청이 수락되었습니다', text: endedText ?? (post.contact_info ? '위 연락처로 작성자에게 연락해 보세요.' : '작성자가 아직 연락처를 남기지 않았습니다.') }
    : myStatus === 'rejected'
      ? { title: '신청이 거절되었습니다', text: '다른 모집글을 찾아보세요.' }
      : { title: '이미 신청하셨습니다', text: endedText ?? '작성자가 수락하면 매칭이 성사됩니다.' };

  const { month, day, weekday } = getKSTComponents(post.play_date);
  const formattedDate = `${month}.${day}(${'일월화수목금토'[weekday]})`;
  const formatTime = (time: string) => time.substring(0, 5);

  // 신청·수락·마감은 목록의 인원과 상태도 바꾼다.
  const refresh = () => Promise.all([mutate().catch(() => {}), refreshLists('matching')]);

  const handleApply = async () => {
    if (!user) {
      setShowLogin(true);
      return;
    }
    
    setIsApplying(true);
    try {
      await sendJson(`/api/matching/${id}/apply`, 'POST', { message: applyMessage || null }, '신청에 실패했습니다.');
      showToast('매칭 신청이 완료되었습니다.', 'success');
      setApplyMessage('');
    } catch (err) {
      showToast((err as Error).message, 'error');
    } finally {
      await refresh();
      setIsApplying(false);
    }
  };

  const handleCancelApplication = async () => {
    const rejected = post.my_application_status === 'rejected';
    if (!confirm(rejected ? '신청 기록을 삭제하시겠습니까?' : '정말 신청을 취소하시겠습니까?')) return;
    setIsApplying(true);
    try {
      await sendJson(`/api/matching/${id}/apply`, 'DELETE', undefined, '취소에 실패했습니다.');
      showToast(rejected ? '신청 기록을 삭제했습니다.' : '신청이 취소되었습니다.', 'success');
    } catch (err) {
      showToast((err as Error).message, 'error');
    } finally {
      await refresh();
      setIsApplying(false);
    }
  };

  const handleApplicationStatus = async (applicationId: string, status: 'accepted' | 'rejected') => {
    setIsDeciding(true);
    try {
      await sendJson(`/api/matching/${id}/apply`, 'PATCH', { application_id: applicationId, status }, '상태 변경에 실패했습니다.');
      showToast(status === 'accepted' ? '수락되었습니다.' : '거절되었습니다.', 'success');
    } catch (err) {
      showToast((err as Error).message, 'error');
    } finally {
      await refresh();
      setIsDeciding(false);
    }
  };

  const handleDeletePost = async () => {
    if (!confirm('정말 이 모집글을 삭제하시겠습니까?')) return;
    setIsDeleting(true);
    try {
      await sendJson(`/api/matching/${id}`, 'DELETE', undefined, '삭제에 실패했습니다.');
      void refreshLists('matching');
      showToast('삭제되었습니다.', 'success');
      router.push('/matching');
    } catch (err) {
      showToast((err as Error).message, 'error');
      setIsDeleting(false);
    }
  };

  const handleUpdateStatus = async (status: 'open' | 'closed' | 'completed' | 'cancelled') => {
    if (status === 'cancelled' && !confirm('정말 경기를 취소하시겠습니까? 되돌릴 수 없으며, 수락한 참가자에게 알림이 갑니다.')) return;
    if (status === 'completed' && !confirm('경기 완료로 처리하시겠습니까? 되돌릴 수 없으며, 더는 신청을 받지 않습니다.')) return;
    setIsUpdatingStatus(true);
    try {
      // undefined is dropped from the JSON, so the stored contact is left alone
      const body = { ...post, contact_type: undefined, contact_info: undefined, status };
      await sendJson(`/api/matching/${id}`, 'PUT', body, '상태 변경에 실패했습니다.');
      showToast('상태가 변경되었습니다.', 'success');
    } catch (err) {
      showToast((err as Error).message, 'error');
    } finally {
      await refresh();
      setIsUpdatingStatus(false);
    }
  };

  const applyForm = (
    <div>
      <h3 className={cn('text-lg mb-4', themeClass('font-black text-black dark:text-slate-100', 'font-bold text-gray-900 dark:text-slate-100'))}>매칭 신청하기</h3>
      <textarea
        id="applyMessage"
        disabled={isApplying}
        value={applyMessage}
        onChange={(e) => setApplyMessage(e.target.value)}
        placeholder="작성자에게 남길 메시지를 적어주세요. (선택)"
        className={cn(
          'w-full px-4 py-3 outline-none transition-all mb-4 min-h-[100px] resize-y',
          themeClass(
            'bg-white dark:bg-slate-800 border-2 border-black dark:border-[#f1f3f8] rounded-[5px] font-bold text-black dark:text-slate-100 focus:shadow-[4px_4px_0px_0px_#000] dark:focus:shadow-[4px_4px_0px_0px_#f1f3f8]',
            'bg-gray-50 dark:bg-slate-900 border border-gray-200 dark:border-slate-700 rounded-xl font-medium text-gray-900 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-green-500'
          )
        )}
        maxLength={200}
      />
      <button
        type="button"
        onClick={handleApply}
        disabled={isApplying}
        className={cn(
          'w-full py-4 text-center transition-all disabled:opacity-50 disabled:cursor-not-allowed',
          themeClass(
            'bg-[#22c55e] border-2 border-black rounded-[5px] font-black text-black shadow-[4px_4px_0px_0px_#000]',
            'bg-green-600 rounded-xl font-bold text-white hover:bg-green-700 shadow-md'
          )
        )}
      >
        {isApplying ? '신청 중...' : '신청하기'}
      </button>
    </div>
  );

  return (
    <div className={cn('min-h-screen py-8', themeClass('bg-nb-bg', 'bg-gray-50 dark:bg-slate-900'))}>
      <div className="container mx-auto px-4 max-w-2xl break-words">
        <button type="button" onClick={() => router.push('/matching')} className={cn('mb-6 flex items-center gap-2 font-bold', themeClass('text-black dark:text-slate-100', 'text-gray-600 dark:text-slate-300 hover:text-gray-900 dark:hover:text-slate-100'))}>
          <span>←</span> 목록으로
        </button>

        {error && <LoadError compact message="새로고침하지 못했습니다. 아래는 전에 받은 내용입니다." isRetrying={isValidating} onRetry={() => { void mutate(); }} />}

        <div className={cn(
          'p-6 mb-6',
          themeClass(
            'bg-white dark:bg-slate-800 border-2 border-black dark:border-[#f1f3f8] rounded-[5px] shadow-[4px_4px_0px_0px_#000] dark:shadow-[4px_4px_0px_0px_#f1f3f8]',
            'bg-white dark:bg-slate-800 rounded-2xl border border-gray-100 dark:border-slate-700 shadow-sm'
          )
        )}>
          <div className="flex flex-wrap items-center gap-2 mb-4">
            <span className={cn(
              'px-2 py-1 text-sm font-bold rounded',
              post.status === 'open' ? themeClass('bg-[#22c55e] text-black border-2 border-black', 'bg-green-100 dark:bg-green-950/40 text-green-700 dark:text-green-300') :
              post.status === 'closed' ? themeClass('bg-[#ffc400] text-black border-2 border-black', 'bg-yellow-100 dark:bg-yellow-950/40 text-yellow-700 dark:text-yellow-300') :
              themeClass('bg-gray-200 text-black border-2 border-black dark:border-[#f1f3f8]', 'bg-gray-100 dark:bg-slate-700 text-gray-700 dark:text-slate-300')
            )}>
              {MATCH_POST_STATUS_LABELS[post.status]}
            </span>
            <span className={cn('px-2 py-1 text-sm font-bold rounded', themeClass('bg-black text-white', 'bg-gray-100 dark:bg-slate-700 text-gray-700 dark:text-slate-300'))}>
              {post.district}
            </span>
            <span className={cn('px-2 py-1 text-sm font-bold rounded', themeClass('bg-[#88aaee] text-black border-2 border-black', 'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'))}>
              {MATCH_TYPE_LABELS[post.match_type]}
            </span>
          </div>

          <h1 className={cn('text-2xl mb-6', themeClass('font-black text-black dark:text-slate-100', 'font-bold text-gray-900 dark:text-slate-100'))}>
            {post.title}
          </h1>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
            <div className="flex items-start gap-3">
              <span className="text-2xl">📅</span>
              <div>
                <div className={cn('text-xs', themeClass('font-bold text-black/50 dark:text-slate-400', 'text-gray-500 dark:text-slate-400'))}>일시</div>
                <div className={cn('font-bold', themeClass('text-black dark:text-slate-100', 'text-gray-900 dark:text-slate-100'))}>
                  {formattedDate} {formatTime(post.play_time_start)} 
                  {post.play_time_end && ` ~ ${formatTime(post.play_time_end)}`}
                </div>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <span className="text-2xl">🏟️</span>
              <div className="min-w-0">
                <div className={cn('text-xs', themeClass('font-bold text-black/50 dark:text-slate-400', 'text-gray-500 dark:text-slate-400'))}>장소</div>
                <div className={cn('font-bold', themeClass('text-black dark:text-slate-100', 'text-gray-900 dark:text-slate-100'))}>{post.court_name}</div>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <span className="text-2xl">👥</span>
              <div>
                <div className={cn('text-xs', themeClass('font-bold text-black/50 dark:text-slate-400', 'text-gray-500 dark:text-slate-400'))}>모집 현황</div>
                <div className={cn('font-bold', themeClass('text-black dark:text-slate-100', 'text-gray-900 dark:text-slate-100'))}>
                  <span className={post.accepted_count >= post.max_participants ? 'text-red-500' : 'text-green-700 dark:text-green-400'}>
                    {post.accepted_count}
                  </span>
                   / {post.max_participants}명
                </div>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <span className="text-2xl">💪</span>
              <div>
                <div className={cn('text-xs', themeClass('font-bold text-black/50 dark:text-slate-400', 'text-gray-500 dark:text-slate-400'))}>조건</div>
                <div className={cn('font-bold', themeClass('text-black dark:text-slate-100', 'text-gray-900 dark:text-slate-100'))}>
                  {post.skill_level ? MATCH_SKILL_FILTER_LABELS[post.skill_level] : '실력무관'}
                  {ntrpRange(post)}
                </div>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <span className="text-2xl">💰</span>
              <div>
                <div className={cn('text-xs', themeClass('font-bold text-black/50 dark:text-slate-400', 'text-gray-500 dark:text-slate-400'))}>비용 (1인)</div>
                <div className={cn('font-bold', themeClass('text-black dark:text-slate-100', 'text-gray-900 dark:text-slate-100'))}>
                  {post.cost_per_person ? `${post.cost_per_person.toLocaleString()}원` : '무료/협의'}
                </div>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <span className="text-2xl">👤</span>
              <div>
                <div className={cn('text-xs', themeClass('font-bold text-black/50 dark:text-slate-400', 'text-gray-500 dark:text-slate-400'))}>작성자</div>
                <div className={cn('font-bold', themeClass('text-black dark:text-slate-100', 'text-gray-900 dark:text-slate-100'))}>{post.author_name}</div>
              </div>
            </div>
          </div>

          <div className={cn('pt-6 border-t', themeClass('border-black dark:border-slate-700', 'border-gray-100 dark:border-slate-700'))}>
            <h3 className={cn('text-lg mb-3', themeClass('font-black text-black dark:text-slate-100', 'font-bold text-gray-900 dark:text-slate-100'))}>상세 내용</h3>
            <div className={cn('whitespace-pre-wrap leading-relaxed', themeClass('font-medium text-black dark:text-slate-200', 'text-gray-700 dark:text-slate-300'))}>
              {post.description || '상세 내용이 없습니다.'}
            </div>
          </div>

          {post.contact_info && post.contact_type && (
            <div className={cn('pt-6 border-t', themeClass('border-black dark:border-slate-700', 'border-gray-100 dark:border-slate-700'))}>
              <div className={cn(
                'p-4 rounded-xl',
                themeClass('bg-green-50 dark:bg-green-950/40 border-2 border-black dark:border-[#f1f3f8]', 'bg-green-50 dark:bg-green-950/40 border border-green-200 dark:border-green-900')
              )}>
                <div className="flex items-center gap-2 mb-2">
                  <span className="text-xl">🔓</span>
                  <h3 className={cn('text-base', themeClass('font-black text-black dark:text-slate-100', 'font-bold text-gray-900 dark:text-slate-100'))}>
                    작성자 연락처
                  </h3>
                </div>
                <div className={cn('text-sm', themeClass('font-bold text-black/60 dark:text-slate-400', 'text-gray-500 dark:text-slate-400'))}>
                  {CONTACT_TYPE_LABELS[post.contact_type]}
                </div>
                <div className={cn('text-lg mt-1', themeClass('font-black text-black dark:text-slate-100', 'font-bold text-gray-900 dark:text-slate-100'))}>
                  {post.contact_info}
                </div>
              </div>
            </div>
          )}

          {myStatus === 'pending' && !endedText && !isAuthor && (
            <div className={cn('pt-6 border-t', themeClass('border-black dark:border-slate-700', 'border-gray-100 dark:border-slate-700'))}>
              <div className={cn(
                'p-4 rounded-xl text-center',
                themeClass('bg-gray-50 dark:bg-slate-700/40 border-2 border-black dark:border-[#f1f3f8]', 'bg-gray-50 dark:bg-slate-700/40 border border-gray-200 dark:border-slate-600')
              )}>
                <span className="text-xl">🔒</span>
                <p className={cn('text-sm mt-1', themeClass('font-bold text-black/60 dark:text-slate-400', 'text-gray-500 dark:text-slate-400'))}>
                  신청이 수락되면 작성자의 연락처가 공개됩니다.
                </p>
              </div>
            </div>
          )}
        </div>

        {isAuthor && (
          <div className={cn(
            'p-6 mb-6 flex flex-wrap gap-3',
            themeClass(
              'bg-white dark:bg-slate-800 border-2 border-black dark:border-[#f1f3f8] rounded-[5px] shadow-[4px_4px_0px_0px_#000] dark:shadow-[4px_4px_0px_0px_#f1f3f8]',
              'bg-white dark:bg-slate-800 rounded-2xl border border-gray-100 dark:border-slate-700 shadow-sm'
            )
          )}>
            <div className="w-full mb-2"><h3 className={cn('text-lg', themeClass('font-black text-black dark:text-slate-100', 'font-bold text-gray-900 dark:text-slate-100'))}>관리</h3></div>
            {post.status === 'open' && (
              <button type="button" onClick={() => handleUpdateStatus('closed')} disabled={isUpdatingStatus} className={cn('px-4 py-2 text-sm disabled:opacity-50 disabled:cursor-not-allowed', themeClass('bg-[#ffc400] text-black font-black border-2 border-black rounded-[5px]', 'bg-yellow-100 text-yellow-800 font-bold rounded-lg'))}>모집 마감</button>
            )}
            {post.status === 'closed' && !isFull && !isPast && (
              <button type="button" onClick={() => handleUpdateStatus('open')} disabled={isUpdatingStatus} className={cn('px-4 py-2 text-sm disabled:opacity-50 disabled:cursor-not-allowed', themeClass('bg-[#22c55e] text-black font-black border-2 border-black rounded-[5px]', 'bg-green-100 text-green-800 font-bold rounded-lg'))}>모집 재개</button>
            )}
            {(post.status === 'open' || post.status === 'closed') && (
              <>
                <button type="button" onClick={() => handleUpdateStatus('completed')} disabled={isUpdatingStatus} className={cn('px-4 py-2 text-sm disabled:opacity-50 disabled:cursor-not-allowed', themeClass('bg-gray-300 text-black font-black border-2 border-black dark:border-[#f1f3f8] rounded-[5px]', 'bg-gray-200 text-gray-800 font-bold rounded-lg'))}>경기 완료</button>
                <button type="button" onClick={() => handleUpdateStatus('cancelled')} disabled={isUpdatingStatus} className={cn('px-4 py-2 text-sm disabled:opacity-50 disabled:cursor-not-allowed', themeClass('bg-[#ff90e8] text-black font-black border-2 border-black rounded-[5px]', 'bg-red-100 text-red-800 font-bold rounded-lg'))}>경기 취소</button>
              </>
            )}
            <div className="w-full mt-2 pt-4 border-t border-gray-200 dark:border-slate-700">
              <button type="button" onClick={handleDeletePost} disabled={isDeleting} className="text-red-500 font-bold text-sm underline disabled:opacity-50 disabled:cursor-not-allowed">삭제하기</button>
            </div>
          </div>
        )}

        {isAuthor && post.applications && (
          <div className={cn(
            'p-6 mb-6',
            themeClass(
              'bg-white dark:bg-slate-800 border-2 border-black dark:border-[#f1f3f8] rounded-[5px] shadow-[4px_4px_0px_0px_#000] dark:shadow-[4px_4px_0px_0px_#f1f3f8]',
              'bg-white dark:bg-slate-800 rounded-2xl border border-gray-100 dark:border-slate-700 shadow-sm'
            )
          )}>
            <h3 className={cn('text-lg mb-4', themeClass('font-black text-black dark:text-slate-100', 'font-bold text-gray-900 dark:text-slate-100'))}>
              신청자 목록 ({post.applications.length})
            </h3>
            {isFull && canAccept && (
              <p className={cn('mb-4 text-sm', themeClass('text-black/60 font-bold dark:text-slate-400', 'text-gray-500 dark:text-slate-400'))}>모집 인원이 찼습니다.</p>
            )}
            {post.applications.length === 0 ? (
              <p className={themeClass('text-black/60 font-bold dark:text-slate-400', 'text-gray-500 dark:text-slate-400')}>아직 신청자가 없습니다.</p>
            ) : (
              <div className="space-y-4">
                {post.applications.map(app => (
                  <div key={app.id} className={cn('p-4 rounded-xl', themeClass('border-2 border-black dark:border-[#f1f3f8] bg-gray-50 dark:bg-slate-700/40', 'border border-gray-200 dark:border-slate-600 bg-gray-50 dark:bg-slate-700/40'))}>
                    <div className="flex justify-between items-start mb-2">
                      <div className={cn('font-bold text-lg', themeClass('text-black dark:text-slate-100', 'text-gray-900 dark:text-slate-100'))}>{app.applicant_name}</div>
                      <span className={cn(
                        'px-2 py-1 text-xs font-bold rounded',
                        app.status === 'pending' ? themeClass('bg-white dark:bg-slate-800 border-2 border-black dark:border-[#f1f3f8] text-black dark:text-slate-100', 'bg-gray-200 dark:bg-slate-700 text-gray-700 dark:text-slate-300') :
                        app.status === 'accepted' ? themeClass('bg-[#22c55e] border-2 border-black text-black', 'bg-green-100 dark:bg-green-950/40 text-green-700 dark:text-green-300') :
                        themeClass('bg-[#ff90e8] border-2 border-black text-black', 'bg-red-100 dark:bg-red-950/40 text-red-700 dark:text-red-300')
                      )}>
                        {APPLICATION_STATUS_LABELS[app.status]}
                      </span>
                    </div>
                    {app.message && (
                      <div className={cn('mb-4 p-3 rounded', themeClass('bg-white dark:bg-slate-900 border-2 border-black dark:border-[#f1f3f8] text-sm font-medium dark:text-slate-200', 'bg-white dark:bg-slate-900 border border-gray-100 dark:border-slate-700 text-sm text-gray-700 dark:text-slate-300'))}>
                        {app.message}
                      </div>
                    )}
                    {app.status === 'pending' && (
                      <div className="flex gap-2 mt-3">
                        {canAccept && (
                          <button
                            type="button"
                            onClick={() => handleApplicationStatus(app.id, 'accepted')}
                            disabled={isDeciding || isFull}
                            className={cn('flex-1 py-2 text-sm disabled:opacity-50 disabled:cursor-not-allowed', themeClass('bg-[#22c55e] text-black font-black border-2 border-black rounded-[5px]', 'bg-green-600 text-white font-bold rounded-lg'))}
                          >
                            수락
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleApplicationStatus(app.id, 'rejected')}
                          disabled={isDeciding}
                          className={cn('flex-1 py-2 text-sm disabled:opacity-50 disabled:cursor-not-allowed', themeClass('bg-white dark:bg-slate-800 dark:text-slate-100 font-black border-2 border-black dark:border-[#f1f3f8] rounded-[5px]', 'bg-white dark:bg-slate-800 border border-gray-300 dark:border-slate-600 text-gray-700 dark:text-slate-200 font-bold rounded-lg'))}
                        >
                          거절
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {!isAuthor && (
          <div className={cn(
            'p-6 mb-6',
            themeClass(
              'bg-white dark:bg-slate-800 border-2 border-black dark:border-[#f1f3f8] rounded-[5px] shadow-[4px_4px_0px_0px_#000] dark:shadow-[4px_4px_0px_0px_#f1f3f8]',
              'bg-white dark:bg-slate-800 rounded-2xl border border-gray-100 dark:border-slate-700 shadow-sm'
            )
          )}>
            {myStatus ? (
              <div className="text-center">
                <div className={cn('text-xl mb-2', themeClass('font-black text-black dark:text-slate-100', 'font-bold text-gray-900 dark:text-slate-100'))}>{myResult.title}</div>
                <p className={cn('mb-6', themeClass('text-black/60 font-bold dark:text-slate-400', 'text-gray-500 dark:text-slate-400'))}>
                  {myResult.text}
                </p>
                <button
                  type="button"
                  onClick={handleCancelApplication}
                  disabled={isApplying}
                  className={cn(
                    'w-full py-4 text-center transition-all disabled:opacity-50 disabled:cursor-not-allowed',
                    themeClass(
                      'bg-white dark:bg-slate-800 border-2 border-black dark:border-[#f1f3f8] rounded-[5px] font-black text-black dark:text-slate-100 shadow-[4px_4px_0px_0px_#000] dark:shadow-[4px_4px_0px_0px_#f1f3f8]',
                      'bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl font-bold text-gray-700 dark:text-slate-200 hover:bg-gray-50 dark:hover:bg-slate-700 shadow-sm'
                    )
                  )}
                >
                  {myStatus === 'rejected' ? '신청 기록 삭제' : '신청 취소'}
                </button>
              </div>
            ) : post.status !== 'open' || isFull || isPast ? (
              <div className="text-center py-4">
                <div className={cn('text-xl', themeClass('font-black text-black dark:text-slate-100', 'font-bold text-gray-900 dark:text-slate-100'))}>
                  모집이 마감되었습니다
                </div>
              </div>
            ) : user ? (
              <ProfileGate feature="matching">{applyForm}</ProfileGate>
            ) : (
              applyForm
            )}
          </div>
        )}
      </div>

      <LoginPrompt
        isOpen={showLogin}
        onClose={() => setShowLogin(false)}
        message="매칭을 신청하려면 로그인이 필요합니다."
      />
    </div>
  );
}
