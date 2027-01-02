'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import useSWR from 'swr';
import { fetchJson, isNotFound } from '@/lib/fetchJson';
import DetailLoadError from '@/components/ui/DetailLoadError';
import LoadError from '@/components/ui/LoadError';
import { useRefreshLists } from '@/lib/hooks/useRefreshLists';
import { useThemeClass, cn } from '@/lib/cn';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { useTransferInterest } from '@/lib/hooks/useTransferInterest';
import { 
  TRANSFER_STATUS_LABELS, 
  CONTACT_TYPE_LABELS, 
  INTEREST_STATUS_LABELS 
} from '@/lib/constants/transfers';
import type { CourtTransfer, TransferStatus } from '@/lib/constants/transfers';
import ProfileGate from '@/components/profile/ProfileGate';
import TransferRuleNotice from '@/components/transfers/TransferRuleNotice';
import Spinner from '@/components/ui/Spinner';
import { formatKST, getKSTComponents } from '@/lib/date';
import { hasStarted } from '@/lib/playTime';
import { sendJson } from '@/lib/utils/sendJson';

const CLOSED_NOTICE: Partial<Record<TransferStatus, string>> = {
  reserved: '다른 분과 거래 중인 글입니다.',
  completed: '거래가 완료된 글입니다.',
  cancelled: '취소된 글입니다.',
  expired: '기간이 만료된 글입니다.',
};

interface TransferDetailProps {
  id: string;
}

function formatDate(dateStr: string) {
  const { year, month, day, weekday } = getKSTComponents(dateStr);
  return `${year}년 ${month}월 ${day}일(${'일월화수목금토'[weekday]})`;
}

export default function TransferDetail({ id }: TransferDetailProps) {
  const themeClass = useThemeClass();
  const { user } = useAuth();
  const router = useRouter();
  const { showToast } = useToast();
  const refreshLists = useRefreshLists();
  
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [message, setMessage] = useState('');

  const { 
    data, 
    error: transferError, 
    isValidating: isTransferValidating,
    mutate: mutateTransfer
  } = useSWR<{ transfer: CourtTransfer, myInterestStatus: string | null }>(
    `/api/transfers/${id}`, 
    fetchJson
  );

  const { 
    myInterest, 
    interests, 
    expressInterest, 
    withdrawInterest, 
    updateInterestStatus,
    hasData: hasInterest,
    isLoading: isInterestLoading,
    isValidating: isInterestValidating,
    error: interestError,
    mutate: mutateInterest
  } = useTransferInterest({ transferId: id, enabled: !!user });

  if (!data && !transferError) {
    return (
      <div className="container py-12 flex justify-center">
        <Spinner size="md" />
      </div>
    );
  }

  if (!data?.transfer || isNotFound(transferError)) {
    return <DetailLoadError what="양도글을" error={transferError} isRetrying={isTransferValidating} onRetry={() => { void mutateTransfer(); }} listHref="/transfers" />;
  }

  const { transfer } = data;
  const isSeller = user?.id === transfer.seller_id;
  const isAvailable = transfer.status === 'available';
  const isReserved = transfer.status === 'reserved';
  const isOpen = isAvailable || isReserved;
  // 시작한 경기도 자정까지는 '양도 가능'으로 남지만 관심 표시는 받지 않는다.
  const canExpress = isAvailable && !hasStarted(transfer.play_date, transfer.play_time_start);
  // 예약중이면 수락된 분이 철회할 수 있어 아직 기다리는 중이다.
  const waitingOver = myInterest?.status === 'pending' && !isOpen;
  const dealCancelled = myInterest?.status === 'accepted' && transfer.status === 'cancelled';

  // 관심 표시를 받지 못했을 때 '없음'으로 보이지 않게 그 자리에 대신 보여준다.
  const interestPlaceholder = interestError && !hasInterest
    ? <LoadError message="관심 표시를 불러오지 못했습니다. 잠시 후 다시 시도해주세요." isRetrying={isInterestValidating} onRetry={() => { void mutateInterest(); }} />
    : isInterestLoading ? <div className="py-6 flex justify-center"><Spinner size="md" /></div> : null;

  // 수락·철회는 글 상태와 연락처 공개까지 바꾸고, 실패도 대개 그사이 상태가 바뀐 경우라 항상 다시 불러온다.
  const refresh = () =>
    Promise.all([
      mutateTransfer(),
      mutateInterest(),
      refreshLists('transfers'),
    ]).catch(() => {});

  const handleStatusChange = async (newStatus: 'completed' | 'cancelled') => {
    if (isSubmitting) return;
    if (!window.confirm(
      newStatus === 'completed'
        ? '양도 완료로 처리하시겠습니까? 되돌릴 수 없습니다.'
        : isReserved
          ? '이 양도를 취소하시겠습니까? 되돌릴 수 없습니다. 다른 분에게 양도하려면 "수락 취소"를 눌러주세요.'
          : '이 양도를 취소하시겠습니까? 되돌릴 수 없습니다.'
    )) return;
    setIsSubmitting(true);
    try {
      await sendJson(`/api/transfers/${id}`, 'PUT', { status: newStatus }, '상태 변경에 실패했습니다.');
      showToast('상태가 변경되었습니다.', 'success');
    } catch (e) {
      showToast(e instanceof Error ? e.message : '오류가 발생했습니다.', 'error');
    } finally {
      await refresh();
      setIsSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (isSubmitting) return;
    if (!window.confirm(
      '이 양도글을 삭제하시겠습니까? 등록한 연락처와 관심 표시도 함께 삭제되며 복구할 수 없습니다.'
      + (isReserved ? ' 아직 이용 시간 전이면 수락한 분에게 취소 알림이 갑니다.' : '')
    )) return;
    setIsSubmitting(true);
    try {
      await sendJson(`/api/transfers/${id}`, 'DELETE', undefined, '삭제에 실패했습니다.');
      await refreshLists('transfers');
      showToast('삭제되었습니다.', 'success');
      router.push('/transfers');
    } catch (e) {
      showToast(e instanceof Error ? e.message : '오류가 발생했습니다.', 'error');
      setIsSubmitting(false);
    }
  };

  const handleExpressInterest = async () => {
    if (isSubmitting) return;
    setIsSubmitting(true);
    try {
      await expressInterest(message);
      showToast('관심을 표시했습니다.', 'success');
      setMessage('');
    } catch (e) {
      showToast(e instanceof Error ? e.message : '오류가 발생했습니다.', 'error');
    } finally {
      await refresh();
      setIsSubmitting(false);
    }
  };

  const handleWithdrawInterest = async () => {
    if (isSubmitting) return;
    if (!window.confirm(
      myInterest?.status !== 'accepted'
        ? '관심 표시를 철회하시겠습니까?'
        : isOpen
          ? '양도받기를 철회하시겠습니까? 판매자 연락처를 더 볼 수 없고, 판매자가 다른 분을 선택할 수 있게 됩니다.'
          : '관심 표시 기록을 삭제하시겠습니까? 판매자 연락처를 더 볼 수 없으며 되돌릴 수 없습니다.'
    )) return;
    
    setIsSubmitting(true);
    try {
      await withdrawInterest();
      showToast('관심 표시를 철회했습니다.', 'success');
    } catch (e) {
      showToast(e instanceof Error ? e.message : '오류가 발생했습니다.', 'error');
    } finally {
      await refresh();
      setIsSubmitting(false);
    }
  };

  const handleAcceptInterest = async (interestId: string) => {
    if (isSubmitting) return;
    setIsSubmitting(true);
    try {
      await updateInterestStatus(interestId, 'accepted');
      showToast('승인되었습니다.', 'success');
    } catch (e) {
      showToast(e instanceof Error ? e.message : '오류가 발생했습니다.', 'error');
    } finally {
      await refresh();
      setIsSubmitting(false);
    }
  };

  const handleRejectInterest = async (interestId: string, wasAccepted = false) => {
    if (isSubmitting) return;
    if (!window.confirm(
      wasAccepted
        ? '수락을 취소하시겠습니까? 상대방은 연락처를 더 볼 수 없고, 다른 분을 선택할 수 있게 됩니다.'
        : '거절하시겠습니까?'
    )) return;
    
    setIsSubmitting(true);
    try {
      await updateInterestStatus(interestId, 'rejected');
      showToast(wasAccepted ? '수락을 취소했습니다.' : '거절되었습니다.', 'success');
    } catch (e) {
      showToast(e instanceof Error ? e.message : '오류가 발생했습니다.', 'error');
    } finally {
      await refresh();
      setIsSubmitting(false);
    }
  };

  return (
    <div className="container py-6">
      <div className="max-w-2xl mx-auto break-words">
        <button
          type="button"
          onClick={() => router.push('/transfers')}
          className={cn(
            'mb-6 flex items-center text-sm font-bold transition-colors',
            themeClass('text-black dark:text-slate-100 hover:opacity-70', 'text-gray-600 dark:text-slate-300 hover:text-gray-900 dark:hover:text-slate-100')
          )}
        >
          <svg className="w-4 h-4 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <title>뒤로가기</title>
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
          </svg>
          목록으로
        </button>

        {(transferError || (interestError && hasInterest)) && (
          <LoadError compact message="새로고침하지 못했습니다. 아래는 전에 받은 내용입니다." isRetrying={isTransferValidating || isInterestValidating} onRetry={() => { void refresh(); }} />
        )}

        <div
          className={cn(
            'overflow-hidden transition-all',
            themeClass(
              'bg-white dark:bg-slate-800 border-[3px] border-black dark:border-[#f1f3f8] rounded-[10px] shadow-[6px_6px_0px_0px_#000] dark:shadow-[6px_6px_0px_0px_#f1f3f8]',
              'bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl shadow-md'
            )
          )}
        >
          <div className="p-6">
            <div className="flex items-center justify-between mb-4">
              <span
                className={cn(
                  'px-3 py-1 text-sm font-bold rounded-full',
                  isAvailable
                    ? themeClass(
                        'bg-green-100 dark:bg-green-950/40 text-green-800 dark:text-green-300 border-2 border-green-800 dark:border-green-700 shadow-[2px_2px_0px_0px_rgba(22,101,52,1)]',
                        'bg-green-100 dark:bg-green-950/40 text-green-800 dark:text-green-300'
                      )
                    : transfer.status === 'expired'
                      ? themeClass(
                          'bg-orange-100 dark:bg-orange-950/40 text-orange-800 dark:text-orange-300 border-2 border-orange-800 dark:border-orange-700 shadow-[2px_2px_0px_0px_rgba(154,52,18,1)]',
                          'bg-orange-100 dark:bg-orange-950/40 text-orange-700 dark:text-orange-300'
                        )
                      : themeClass(
                          'bg-gray-200 dark:bg-slate-700 text-gray-700 dark:text-slate-300 border-2 border-gray-700 dark:border-slate-500 shadow-[2px_2px_0px_0px_rgba(55,65,81,1)]',
                          'bg-gray-100 dark:bg-slate-700 text-gray-600 dark:text-slate-300'
                        )
                )}
              >
                {TRANSFER_STATUS_LABELS[transfer.status]}
              </span>
              <span className="text-sm font-medium text-gray-500 dark:text-slate-400">{transfer.district}</span>
            </div>

            <h1 className={cn('text-2xl font-black mb-6', themeClass('text-black dark:text-slate-100', 'text-gray-900 dark:text-slate-100'))}>
              {transfer.title}
            </h1>

            <div className="flex items-center gap-3 mb-8">
              <div
                className={cn(
                  'w-10 h-10 rounded-full flex items-center justify-center font-bold text-lg',
                  themeClass('bg-blue-100 text-black border-2 border-black dark:border-[#f1f3f8]', 'bg-blue-50 text-blue-600')
                )}
              >
                {transfer.seller_name?.[0] || '익'}
              </div>
              <div>
                <div className={cn('font-bold', themeClass('text-black dark:text-slate-100', 'text-gray-900 dark:text-slate-100'))}>
                  {transfer.seller_name}
                </div>
                <div className="text-xs text-gray-500 dark:text-slate-400">
                  {formatKST(transfer.created_at, { year: 'numeric', month: 'numeric', day: 'numeric' })}
                </div>
              </div>
            </div>

            <div
              className={cn(
                'grid grid-cols-1 md:grid-cols-2 gap-4 mb-8 p-4 rounded-lg',
                themeClass('bg-yellow-50 dark:bg-yellow-950/30 border-2 border-black dark:border-[#f1f3f8]', 'bg-gray-50 dark:bg-slate-900 border border-gray-100 dark:border-slate-700')
              )}
            >
              <div className="flex items-start gap-3">
                <span className="text-xl">🏟️</span>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-gray-500 dark:text-slate-400 mb-0.5">코트</div>
                  <div className={cn('font-bold', themeClass('text-black dark:text-slate-100', 'text-gray-900 dark:text-slate-100'))}>
                    {transfer.court_name}
                  </div>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <span className="text-xl">📅</span>
                <div>
                  <div className="text-xs font-bold text-gray-500 dark:text-slate-400 mb-0.5">일시</div>
                  <div className={cn('font-bold', themeClass('text-black dark:text-slate-100', 'text-gray-900 dark:text-slate-100'))}>
                    {formatDate(transfer.play_date)} {transfer.play_time_start}
                    {transfer.play_time_end ? `~${transfer.play_time_end}` : ''}
                  </div>
                </div>
              </div>
            </div>

            <TransferRuleNotice className="mb-8" />

            <div className="mb-8">
              <h3 className="text-sm font-bold text-gray-500 dark:text-slate-400 mb-3">상세 내용</h3>
              <p className={cn('whitespace-pre-wrap leading-relaxed', themeClass('text-black dark:text-slate-200', 'text-gray-700 dark:text-slate-300'))}>
                {transfer.description || '상세 내용이 없습니다.'}
              </p>
            </div>
            
            {transfer.contact_info && transfer.contact_type && (
              <div className={cn(
                'mb-8 p-5 rounded-lg border-2 border-dashed',
                themeClass('border-black dark:border-[#f1f3f8] bg-blue-50 dark:bg-blue-950/40', 'border-blue-300 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40')
              )}>
                <h3 className={cn('font-bold mb-2 flex items-center gap-2', themeClass('text-black dark:text-slate-100', 'text-gray-900 dark:text-slate-100'))}>
                  <span className="text-xl">🔓</span> 판매자 연락처
                </h3>
                <div className="flex items-center gap-2">
                  <span className="shrink-0 text-sm font-bold text-blue-600 dark:text-blue-300 bg-blue-100 dark:bg-blue-900/50 px-2 py-1 rounded">
                    {CONTACT_TYPE_LABELS[transfer.contact_type]}
                  </span>
                  <span className={cn('min-w-0 font-bold', themeClass('text-black dark:text-slate-100', 'text-gray-900 dark:text-slate-100'))}>
                    {transfer.contact_info}
                  </span>
                </div>
              </div>
            )}
            
            {!isSeller && (
              <div className={cn('mt-8 pt-8 border-t', themeClass('border-black dark:border-slate-700', 'border-gray-200 dark:border-slate-700'))}>
                {!user ? (
                  <div className="text-center p-6 bg-gray-50 dark:bg-slate-900 rounded-lg border border-gray-200 dark:border-slate-700">
                    <p className="mb-4 text-gray-600 dark:text-slate-300">이 코트에 관심이 있으신가요?</p>
                    <Link 
                      href={`/login?redirect=/transfers/${id}`}
                      className={cn(
                        'inline-block px-6 py-2 rounded-lg font-bold transition-all',
                        themeClass('bg-black text-white hover:-translate-y-1 shadow-[4px_4px_0px_0px_#000] dark:shadow-[4px_4px_0px_0px_#f1f3f8]', 'bg-gray-900 text-white hover:bg-gray-800')
                      )}
                    >
                      로그인하고 관심 표시하기
                    </Link>
                  </div>
                ) : interestPlaceholder ?? (!myInterest ? (
                  canExpress ? (
                    <ProfileGate feature="transfers">
                      <div className="space-y-4">
                        <div>
                          <label htmlFor="message" className="block text-sm font-bold text-gray-700 dark:text-slate-200 mb-2">
                            판매자에게 남길 메시지 (선택)
                          </label>
                          <textarea
                            id="message"
                            disabled={isSubmitting}
                            maxLength={200}
                            rows={3}
                            className={cn(
                              'w-full p-3 rounded-lg resize-none',
                              themeClass(
                                'border-[2px] border-black dark:border-slate-600 bg-white dark:bg-slate-900 dark:text-slate-100 focus:ring-0 focus:outline-none',
                                'border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-blue-500 focus:border-blue-500'
                              )
                            )}
                            placeholder="예: 꼭 양도받고 싶습니다!"
                            value={message}
                            onChange={(e) => setMessage(e.target.value)}
                          />
                          <div className="text-right text-xs text-gray-500 dark:text-slate-400 mt-1">
                            {message.length} / 200
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={handleExpressInterest}
                          disabled={isSubmitting}
                          className={cn(
                            'w-full py-4 rounded-lg font-bold text-lg transition-all disabled:opacity-50 disabled:cursor-not-allowed',
                            themeClass(
                              'bg-yellow-400 text-black border-[3px] border-black hover:-translate-y-[2px] shadow-[4px_4px_0px_0px_#000]',
                              'bg-yellow-400 text-gray-900 border border-yellow-500 hover:bg-yellow-500 shadow-md'
                            )
                          )}
                        >
                          관심 있어요 💛
                        </button>
                      </div>
                    </ProfileGate>
                  ) : (
                    <div className="text-center p-4 bg-gray-100 dark:bg-slate-700 text-gray-500 dark:text-slate-400 rounded-lg font-bold">
                      {CLOSED_NOTICE[isAvailable ? 'expired' : transfer.status]}
                    </div>
                  )
                ) : (
                  <div className={cn(
                    'p-4 rounded-lg flex items-center justify-between gap-3',
                    (myInterest.status === 'pending' || dealCancelled) && themeClass('bg-gray-100 dark:bg-slate-700 border-2 border-black dark:border-[#f1f3f8]', 'bg-gray-50 dark:bg-slate-900 border border-gray-200 dark:border-slate-700'),
                    myInterest.status === 'accepted' && !dealCancelled && themeClass('bg-green-100 dark:bg-green-950/40 border-2 border-green-800 dark:border-green-700', 'bg-green-50 dark:bg-green-950/40 border border-green-200 dark:border-green-900'),
                    myInterest.status === 'rejected' && themeClass('bg-red-100 dark:bg-red-950/40 border-2 border-red-800 dark:border-red-700', 'bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900')
                  )}>
                    <div className="min-w-0">
                      <div className="font-bold flex items-center gap-2 mb-1">
                        내 관심 표시 
                        {!waitingOver && !dealCancelled && (
                          <span className={cn(
                            'text-xs px-2 py-0.5 rounded-full',
                            myInterest.status === 'pending' && 'bg-gray-200 dark:bg-slate-600 text-gray-700 dark:text-slate-200',
                            myInterest.status === 'accepted' && 'bg-green-200 dark:bg-green-900/60 text-green-800 dark:text-green-200',
                            myInterest.status === 'rejected' && 'bg-red-200 dark:bg-red-900/60 text-red-800 dark:text-red-200'
                          )}>
                            {INTEREST_STATUS_LABELS[myInterest.status]}
                          </span>
                        )}
                      </div>
                      {myInterest.status === 'pending' && CLOSED_NOTICE[transfer.status] && (
                        <p className="mb-1 text-sm font-bold">{CLOSED_NOTICE[transfer.status]}</p>
                      )}
                      {dealCancelled && <p className="mb-1 text-sm font-bold">판매자가 양도를 취소했습니다.</p>}
                      <p className="text-sm text-gray-600 dark:text-slate-300">{myInterest.message || '메시지 없음'}</p>
                    </div>
                    
                    <button
                      type="button"
                      onClick={handleWithdrawInterest}
                      disabled={isSubmitting}
                      className={cn(
                        'shrink-0 px-3 py-1.5 text-sm font-bold rounded disabled:opacity-50 disabled:cursor-not-allowed',
                        themeClass('border-2 border-black dark:border-slate-500 dark:text-slate-100 hover:bg-gray-200 dark:hover:bg-slate-600', 'border border-gray-300 dark:border-slate-600 text-gray-600 dark:text-slate-300 hover:bg-gray-100 dark:hover:bg-slate-700')
                      )}
                    >
                      철회
                    </button>
                  </div>
                ))}
              </div>
            )}
            
            {isSeller && (
              <div className={cn('mt-8 pt-8 border-t', themeClass('border-black dark:border-slate-700', 'border-gray-200 dark:border-slate-700'))}>
                <h3 className={cn('font-bold mb-4 flex items-center gap-2', themeClass('text-black dark:text-slate-100', 'text-gray-900 dark:text-slate-100'))}>
                  관심 표시한 유저
                  <span className={cn(
                    'px-2 py-0.5 text-xs rounded-full',
                    themeClass('bg-black text-white', 'bg-blue-100 dark:bg-blue-900/50 text-blue-800 dark:text-blue-300')
                  )}>
                    {interestPlaceholder ? '-' : `${interests.length}명`}
                  </span>
                </h3>

                {interestPlaceholder ?? (interests.length === 0 ? (
                  <div className="text-center p-6 text-gray-500 dark:text-slate-400 bg-gray-50 dark:bg-slate-900 rounded-lg">
                    아직 관심 표시한 유저가 없습니다.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {interests.map((interest) => (
                      <div 
                        key={interest.id}
                        className={cn(
                          'p-4 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-4',
                          themeClass('border-2 border-black dark:border-slate-600', 'border border-gray-200 dark:border-slate-700')
                        )}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 mb-1">
                            <span className="font-bold dark:text-slate-100">{interest.buyer_name}</span>
                            <span className="text-xs text-gray-500 dark:text-slate-400">
                              {formatKST(interest.created_at, { dateStyle: 'medium', timeStyle: 'short' })}
                            </span>
                            {interest.status !== 'pending' && (
                              <span className={cn(
                                'text-xs px-2 py-0.5 rounded-full font-bold',
                                interest.status === 'accepted' ? 'bg-green-100 dark:bg-green-950/40 text-green-700 dark:text-green-300' : 'bg-red-100 dark:bg-red-950/40 text-red-700 dark:text-red-300'
                              )}>
                                {INTEREST_STATUS_LABELS[interest.status]}
                              </span>
                            )}
                          </div>
                          <p className="text-sm text-gray-700 dark:text-slate-300">{interest.message || '메시지 없음'}</p>
                        </div>
                        
                        {((interest.status === 'pending' && isOpen) || (interest.status === 'accepted' && isOpen)) && (
                          <div className="flex shrink-0 gap-2">
                            {isAvailable && (
                              <button
                                type="button"
                                onClick={() => handleAcceptInterest(interest.id)}
                                disabled={isSubmitting}
                                className={cn(
                                  'px-4 py-1.5 text-sm font-bold rounded transition-colors disabled:opacity-50 disabled:cursor-not-allowed',
                                  themeClass('bg-green-400 text-black border-2 border-black hover:-translate-y-0.5 shadow-[2px_2px_0px_0px_#000]', 'bg-green-600 text-white hover:bg-green-700')
                                )}
                              >
                                수락
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleRejectInterest(interest.id, interest.status === 'accepted')}
                              disabled={isSubmitting}
                              className={cn(
                                'px-4 py-1.5 text-sm font-bold rounded transition-colors disabled:opacity-50 disabled:cursor-not-allowed',
                                themeClass('bg-red-400 text-black border-2 border-black hover:-translate-y-0.5 shadow-[2px_2px_0px_0px_#000]', 'bg-white dark:bg-slate-800 border border-red-500 dark:border-red-700 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40')
                              )}
                            >
                              {interest.status === 'accepted' ? '수락 취소' : '거절'}
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div
            className={cn(
              'p-6 border-t flex flex-col md:flex-row items-center justify-between gap-4',
              themeClass('border-black dark:border-slate-700 bg-gray-50 dark:bg-slate-900', 'border-gray-200 dark:border-slate-700 bg-gray-50/50 dark:bg-slate-900/50')
            )}
          >
            <div>
              <div className="text-sm font-bold text-gray-500 dark:text-slate-400 mb-1">양도 금액</div>
              {transfer.is_free ? (
                <div className={cn('text-3xl font-black', themeClass('text-blue-600 dark:text-blue-400', 'text-blue-600 dark:text-blue-400'))}>
                  무료 나눔
                </div>
              ) : (
                <div className="flex items-end gap-2">
                  <span className={cn('text-3xl font-black', themeClass('text-black dark:text-slate-100', 'text-gray-900 dark:text-slate-100'))}>
                    {transfer.asking_price.toLocaleString()}원
                  </span>
                  {transfer.asking_price < transfer.original_price && (
                    <span className="text-sm text-gray-500 dark:text-slate-400 line-through mb-1">
                      원가 {transfer.original_price.toLocaleString()}원
                    </span>
                  )}
                </div>
              )}
            </div>

            <div className="w-full md:w-auto flex flex-col sm:flex-row gap-3">
              {isSeller && (
                <>
                  {isOpen && (
                    <button
                      type="button"
                      onClick={() => handleStatusChange('completed')}
                      disabled={isSubmitting}
                      className={cn(
                        'w-full md:w-auto px-6 py-3 rounded-lg font-bold transition-all disabled:opacity-50 disabled:cursor-not-allowed',
                        themeClass(
                          'bg-black text-white border-2 border-black dark:border-[#f1f3f8] hover:-translate-y-[2px] shadow-[4px_4px_0px_0px_#000] dark:shadow-[4px_4px_0px_0px_#f1f3f8]',
                          'bg-gray-900 text-white hover:bg-gray-800 shadow-md hover:shadow-lg'
                        )
                      )}
                    >
                      양도 완료 처리
                    </button>
                  )}
                  {isOpen && (
                    <button
                      type="button"
                      onClick={() => handleStatusChange('cancelled')}
                      disabled={isSubmitting}
                      className={cn(
                        'w-full md:w-auto px-6 py-3 rounded-lg font-bold transition-all disabled:opacity-50 disabled:cursor-not-allowed',
                        themeClass(
                          'bg-white text-red-600 border-2 border-red-600 hover:-translate-y-[2px] shadow-[4px_4px_0px_0px_#dc2626]',
                          'bg-white text-red-600 border border-red-200 hover:bg-red-50 shadow-sm'
                        )
                      )}
                    >
                      거래 취소
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleDelete}
                    disabled={isSubmitting}
                    className="px-4 py-3 text-sm font-bold text-red-600 dark:text-red-400 underline disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    삭제하기
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
