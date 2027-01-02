'use client';

import { charCount } from '@/lib/utils/sanitize';
import { useState, useEffect, useRef, useCallback, useId } from 'react';
import { useThemeClass, cn } from '@/lib/cn';
import { useToast } from '@/contexts/ToastContext';
import Spinner from '@/components/ui/Spinner';

interface FeedbackModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const CATEGORIES = [
  { value: 'feature', label: '기능 요청', emoji: '💡' },
  { value: 'bug', label: '버그 제보', emoji: '🐛' },
  { value: 'other', label: '기타', emoji: '💬' },
] as const;

const HISTORY_KEY = 'feedbackOpen';

type CategoryValue = (typeof CATEGORIES)[number]['value'];

export default function FeedbackModal({ isOpen, onClose }: FeedbackModalProps) {
  const themeClass = useThemeClass();
  const { showToast } = useToast();
  const [category, setCategory] = useState<CategoryValue | null>(null);
  const [content, setContent] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const modalRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLElement | null>(null);
  const pressedOutsideRef = useRef(false);
  const titleId = useId();
  const contentId = useId();
  const categoryId = useId();

  const contentLength = content.trim().length;
  const isValid = category !== null && charCount(content.trim()) >= 5 && contentLength <= 500;

  const handleClose = useCallback(() => {
    setCategory(null);
    setContent('');
    setIsSubmitting(false);
    onClose();
    if (window.history.state?.[HISTORY_KEY]) window.history.back();
  }, [onClose]);

  // 뒤로 가기가 페이지를 떠나지 않고 창만 닫도록 같은 주소를 방문 기록에 하나 더 쌓는다.
  useEffect(() => {
    if (!isOpen || window.history.state?.[HISTORY_KEY]) return;
    window.history.pushState({ ...window.history.state, [HISTORY_KEY]: true }, '');
  }, [isOpen]);

  // 이때는 쓰던 글을 지우지 않는다.
  useEffect(() => {
    if (!isOpen) return;
    const handlePopState = () => {
      if (!window.history.state?.[HISTORY_KEY]) onClose();
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (isOpen) {
      triggerRef.current = document.activeElement as HTMLElement | null;
      requestAnimationFrame(() => {
        const firstFocusable = modalRef.current?.querySelector<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        );
        firstFocusable?.focus();
      });
    } else {
      const trigger = triggerRef.current;
      triggerRef.current = null;
      if (trigger) {
        requestAnimationFrame(() => trigger.focus());
      }
    }
  }, [isOpen]);

  const handleKeyDown = useCallback((e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') {
      handleClose();
      return;
    }
    if (e.key !== 'Tab') return;

    const modal = modalRef.current;
    if (!modal) return;

    const focusableEls = modal.querySelectorAll<HTMLElement>(
      'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
    );
    if (focusableEls.length === 0) return;

    const first = focusableEls[0];
    const last = focusableEls[focusableEls.length - 1];

    if (e.shiftKey && (document.activeElement === first || document.activeElement === modal)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }, [handleClose]);

  async function handleSubmit() {
    if (!isValid || isSubmitting) return;

    setIsSubmitting(true);
    try {
      const res = await fetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ category, content: content.trim() }),
      });

      if (!res.ok) {
        const data = await res.json();
        showToast(data.error || '제출에 실패했습니다.', 'error');
        return;
      }

      showToast('소중한 의견 감사합니다!', 'success');
      handleClose();
    } catch {
      showToast('네트워크 오류가 발생했습니다.', 'error');
    } finally {
      setIsSubmitting(false);
    }
  }

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 pb-[calc(4.5rem+env(safe-area-inset-bottom))] sm:pb-4"
      // 글을 끌어서 고르다 창 밖에서 떼어도 click은 여기로 온다. 밖에서 누르기 시작했을 때만 닫는다.
      onPointerDown={(e) => { pressedOutsideRef.current = !modalRef.current?.contains(e.target as Node); }}
      onClick={() => { if (pressedOutsideRef.current) handleClose(); }}
      onKeyDown={handleKeyDown}
    >
      <div className="absolute inset-0 bg-black/50" />
      <div
        ref={modalRef}
        role="document"
        tabIndex={-1}
        className={cn(
          'relative w-full max-w-md max-h-full overflow-y-auto p-6 outline-none',
          themeClass(
            'bg-[#fffbeb] dark:bg-slate-800 border-[3px] border-black dark:border-[#f1f3f8] shadow-[6px_6px_0px_0px_rgba(0,0,0,1)] dark:shadow-[6px_6px_0px_0px_#f1f3f8]',
            'bg-white dark:bg-slate-800 rounded-xl shadow-xl border border-gray-200 dark:border-slate-700'
          )
        )}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-5">
          <h2 id={titleId} className={cn(
            'text-lg font-bold',
            themeClass('uppercase tracking-wide', 'text-gray-900 dark:text-slate-100')
          )}>
            의견 보내기
          </h2>
          <button
            type="button"
            onClick={handleClose}
            aria-label="닫기"
            className={cn(
              'w-8 h-8 flex items-center justify-center text-lg',
              themeClass(
                'border-2 border-black dark:border-[#f1f3f8] bg-white dark:bg-slate-700 hover:bg-red-100 dark:hover:bg-slate-600 font-black',
                'text-gray-500 dark:text-slate-400 hover:text-gray-700 dark:hover:text-slate-300 rounded-full hover:bg-gray-100 dark:hover:bg-slate-700'
              )
            )}
          >
            <span aria-hidden="true">✕</span>
          </button>
        </div>

        <div className="mb-4">
          <p id={categoryId} className={cn(
            'text-sm mb-2',
            themeClass('font-bold', 'text-gray-600 dark:text-slate-300 font-medium')
          )}>
            카테고리 (필수)
          </p>
          <div role="group" aria-labelledby={categoryId} className="flex gap-2">
            {CATEGORIES.map((cat) => (
              <button
                type="button"
                key={cat.value}
                onClick={() => setCategory(cat.value)}
                aria-pressed={category === cat.value}
                className={cn(
                  'flex-1 py-2 px-3 text-sm transition-colors',
                  themeClass(
                    cn(
                      'border-2 border-black dark:border-[#f1f3f8] font-bold',
                      category === cat.value
                        ? 'bg-black text-white'
                        : 'bg-white dark:bg-slate-700 hover:bg-gray-100 dark:hover:bg-slate-600'
                    ),
                    cn(
                      'rounded-lg border',
                      category === cat.value
                        ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                        : 'border-gray-200 dark:border-slate-700 hover:border-gray-300 dark:hover:border-slate-600 text-gray-600 dark:text-slate-300'
                    )
                  )
                )}
              >
                {cat.emoji} {cat.label}
              </button>
            ))}
          </div>
        </div>

        <div className="mb-4">
          <label htmlFor={contentId} className={cn(
            'block text-sm mb-2',
            themeClass('font-bold', 'text-gray-600 dark:text-slate-300 font-medium')
          )}>
            내용
          </label>
          <textarea
            id={contentId}
            required
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="개선할 점이나 원하는 기능을 자유롭게 적어주세요 (5자 이상)"
            rows={4}
            maxLength={500}
            className={cn(
              'w-full resize-none text-sm p-3',
              themeClass(
                'border-2 border-black dark:border-[#f1f3f8] bg-white dark:bg-slate-700 placeholder:text-gray-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-black',
                'border border-gray-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-700 placeholder:text-gray-500 dark:placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent'
              )
            )}
          />
          <p className={cn(
            'text-xs mt-1 text-right',
            themeClass('font-mono', 'text-gray-500 dark:text-slate-400')
          )}>
            {contentLength}/500
          </p>
        </div>

        <button
          type="button"
          onClick={handleSubmit}
          disabled={!isValid || isSubmitting}
          className={cn(
            'w-full py-3 text-sm font-bold transition-colors',
            themeClass(
              cn(
                'border-2 border-black dark:border-[#f1f3f8]',
                isValid && !isSubmitting
                  ? 'bg-black text-white hover:bg-gray-800 active:translate-x-[2px] active:translate-y-[2px]'
                  : 'bg-gray-200 dark:bg-slate-700 text-gray-500 dark:text-slate-400 cursor-not-allowed'
              ),
              cn(
                'rounded-lg',
                isValid && !isSubmitting
                  ? 'bg-blue-600 text-white hover:bg-blue-700'
                  : 'bg-gray-100 dark:bg-slate-700 text-gray-400 dark:text-slate-500 cursor-not-allowed'
              )
            )
          )}
        >
          {isSubmitting ? <><Spinner className="inline" /> 제출 중...</> : '제출하기'}
        </button>
      </div>
    </div>
  );
}
