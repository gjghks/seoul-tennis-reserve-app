'use client';

import { useState, useEffect, useCallback } from 'react';
import Image from 'next/image';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { supabase } from '@/lib/supabase';
import { useThemeClass } from '@/lib/cn';
import ReviewForm from './ReviewForm';
import EmptyState from '@/components/ui/EmptyState';
import { formatKST } from '@/lib/date';

export interface Review {
  id: string;
  user_id: string;
  court_id: string;
  place_name: string | null;
  court_name: string;
  district: string;
  rating: number;
  content: string;
  images?: string[];
  created_at: string;
  updated_at: string;
}

interface ReviewListProps {
  reviews: Review[];
  onReviewDeleted: () => void;
}

interface LightboxState {
  images: string[];
  currentIndex: number;
}

export default function ReviewList({ reviews, onReviewDeleted }: ReviewListProps) {
  const themeClass = useThemeClass();
  const { user } = useAuth();
  const { showToast } = useToast();
  const [lightbox, setLightbox] = useState<LightboxState | null>(null);
  const [editingReview, setEditingReview] = useState<Review | null>(null);

  const openLightbox = useCallback((images: string[], index: number) => {
    setLightbox({ images, currentIndex: index });
  }, []);

  const closeLightbox = useCallback(() => {
    setLightbox(null);
  }, []);

  const goToPrev = useCallback(() => {
    if (!lightbox) return;
    setLightbox(prev => prev ? {
      ...prev,
      currentIndex: prev.currentIndex === 0 ? prev.images.length - 1 : prev.currentIndex - 1
    } : null);
  }, [lightbox]);

  const goToNext = useCallback(() => {
    if (!lightbox) return;
    setLightbox(prev => prev ? {
      ...prev,
      currentIndex: prev.currentIndex === prev.images.length - 1 ? 0 : prev.currentIndex + 1
    } : null);
  }, [lightbox]);

  const formatDate = (dateStr: string) => {
    return formatKST(dateStr, {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
  };

  const isEditedReview = (review: Review) => {
    const createdTime = new Date(review.created_at).getTime();
    const updatedTime = new Date(review.updated_at).getTime();
    return updatedTime - createdTime > 60_000;
  };

  const handleDelete = async (reviewId: string) => {
    if (!confirm('후기를 삭제하시겠습니까?')) return;

    try {
      const { data: { session } } = await supabase.auth.getSession();

      const res = await fetch(`/api/reviews?id=${reviewId}`, {
        method: 'DELETE',
        headers: {
          'Authorization': `Bearer ${session?.access_token}`,
        },
      });

      if (!res.ok) {
        throw new Error('삭제 실패');
      }

      onReviewDeleted();
    } catch (error) {
      console.error('Failed to delete review:', error);
      showToast('후기 삭제에 실패했습니다.', 'error');
    }
  };

  const StarRating = ({ rating }: { rating: number }) => (
    <div className="flex gap-0.5">
      {[1, 2, 3, 4, 5].map((star) => (
        <span
          key={star}
          className={`text-lg ${star <= rating ? 'text-yellow-400' : 'text-gray-300 dark:text-slate-600'}`}
          aria-hidden="true"
        >
          ★
        </span>
      ))}
      <span className="sr-only">평점 {rating}점</span>
    </div>
  );

  const ImageGallery = ({ images }: { images: string[] }) => {
    if (!images || images.length === 0) return null;

    return (
      <div className="mt-3 flex gap-2 flex-wrap">
        {images.map((url, index) => (
          <button
            key={url}
            type="button"
            onClick={() => openLightbox(images, index)}
            className={`relative w-20 h-20 overflow-hidden flex-shrink-0 ${themeClass('border-2 border-black dark:border-slate-700 rounded-[5px]', 'border border-gray-200 dark:border-slate-700 rounded-lg')} hover:opacity-80 transition-opacity`}
          >
            <Image
              src={url}
              alt={`후기 이미지 ${index + 1}`}
              fill
              sizes="80px"
              className="object-cover"
            />
          </button>
        ))}
      </div>
    );
  };

  useEffect(() => {
    if (!lightbox) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      switch (e.key) {
        case 'Escape':
          closeLightbox();
          break;
        case 'ArrowLeft':
          goToPrev();
          break;
        case 'ArrowRight':
          goToNext();
          break;
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    document.body.style.overflow = 'hidden';

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = '';
    };
  }, [lightbox, closeLightbox, goToPrev, goToNext]);

  const Lightbox = () => {
    if (!lightbox) return null;

    const { images, currentIndex } = lightbox;
    const currentImage = images[currentIndex];
    const hasMultipleImages = images.length > 1;

    const handleBackdropClick = (e: React.MouseEvent) => {
      if (e.target === e.currentTarget) {
        closeLightbox();
      }
    };

    return (
      <div
        className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center"
        onClick={handleBackdropClick}
        onKeyDown={(e) => e.key === 'Escape' && closeLightbox()}
        role="dialog"
        aria-modal="true"
        aria-label="이미지 확대 보기"
      >
        <button
          type="button"
          onClick={closeLightbox}
          className="absolute top-4 right-4 z-10 w-10 h-10 flex items-center justify-center text-white bg-white/20 rounded-full hover:bg-white/30 transition-colors"
          aria-label="닫기"
        >
          <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>

        {hasMultipleImages && (
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); goToPrev(); }}
            className="absolute left-4 z-10 w-12 h-12 flex items-center justify-center text-white bg-white/20 rounded-full hover:bg-white/30 transition-colors"
            aria-label="이전 이미지"
          >
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
            </svg>
          </button>
        )}

        {hasMultipleImages && (
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); goToNext(); }}
            className="absolute right-4 z-10 w-12 h-12 flex items-center justify-center text-white bg-white/20 rounded-full hover:bg-white/30 transition-colors"
            aria-label="다음 이미지"
          >
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
            </svg>
          </button>
        )}

         <div className="relative max-w-4xl max-h-[90vh] w-full h-full mx-16">
           <Image
             src={currentImage}
             alt={`후기 이미지 ${currentIndex + 1}`}
             fill
             sizes="(max-width: 768px) 100vw, (max-width: 1200px) 80vw, 60vw"
             unoptimized
             className="object-contain"
             priority
           />
         </div>

        {hasMultipleImages && (
          <div className="absolute bottom-6 left-1/2 -translate-x-1/2 px-4 py-2 bg-black/50 rounded-full text-white text-sm font-medium">
            {currentIndex + 1} / {images.length}
          </div>
        )}
      </div>
    );
  };

  if (reviews.length === 0) {
    return (
      <div className={`${themeClass('bg-gray-100 dark:bg-slate-800 border-2 border-black dark:border-slate-700 rounded-[5px]', 'bg-gray-50 dark:bg-slate-900 rounded-xl')} `}>
        <EmptyState
          icon={
            <svg className={themeClass('w-14 h-14 mx-auto mb-1', 'w-12 h-12 mx-auto mb-1')} viewBox="0 0 64 64" fill="none" aria-hidden="true">
              <g style={{ animation: 'gentle-float 3s ease-in-out infinite' }}>
                <path d="M12 14 C12 10 16 6 20 6 L44 6 C48 6 52 10 52 14 L52 34 C52 38 48 42 44 42 L24 42 L16 50 L16 42 L20 42 C16 42 12 38 12 34 Z" className={themeClass('fill-white dark:fill-slate-700 stroke-black dark:stroke-slate-500 stroke-[2.5]', 'fill-white dark:fill-slate-700 stroke-gray-300 dark:stroke-slate-500 stroke-[1.5]')} />
                <path d="M28 28 Q28 32 32 32 Q28 32 28 36 Q28 32 24 32 Q28 32 28 28 Z" className={themeClass('fill-[#facc15]', 'fill-green-300')} />
              </g>
              <circle cx="56" cy="10" r="2" className={themeClass('fill-black dark:fill-slate-300', 'fill-gray-400 dark:fill-slate-500')} style={{ animation: 'fav-sparkle 2.5s ease-in-out infinite', animationDelay: '0s' }} />
              <circle cx="8" cy="44" r="1.5" className={themeClass('fill-black dark:fill-slate-300', 'fill-gray-400 dark:fill-slate-500')} style={{ animation: 'fav-sparkle 2.5s ease-in-out infinite', animationDelay: '0.5s' }} />
            </svg>
          }
          title="아직 후기가 없습니다"
          description="첫 번째 후기를 작성해 보세요!"
          size="sm"
        />
      </div>
    );
  }

  return (
    <>
      <Lightbox />
      <div className="space-y-4">
        {reviews.map((review) => (
          <article
            key={review.id}
            className={`p-4 ${themeClass('bg-white dark:bg-slate-800 border-2 border-black dark:border-slate-700 rounded-[5px] shadow-[3px_3px_0px_0px_#000] dark:shadow-[3px_3px_0px_0px_#f1f3f8]', 'bg-white dark:bg-slate-800 rounded-xl border border-gray-100 dark:border-slate-700')}`}
          >
            {editingReview?.id === review.id ? (
              <ReviewForm
                courtId={review.court_id}
                courtName={review.court_name}
                district={review.district}
                placeName={review.place_name ?? ''}
                editingReview={review}
                onReviewAdded={onReviewDeleted}
                onCancelEdit={() => setEditingReview(null)}
              />
            ) : (
              <div className="flex items-start justify-between gap-3">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-3 mb-2">
                    <StarRating rating={review.rating} />
                    <span className={`text-sm ${themeClass('text-black/60 dark:text-slate-400 font-medium', 'text-gray-400 dark:text-slate-500')} `}>
                      {formatDate(review.created_at)}
                      {isEditedReview(review) && (
                        <span className={themeClass('ml-1 text-black/60 dark:text-slate-400 font-bold', 'ml-1 text-green-700 dark:text-green-400 font-medium')}>
                          (수정됨)
                        </span>
                      )}
                    </span>
                  </div>
                  <p className={`whitespace-pre-wrap break-words ${themeClass('text-black/80 dark:text-slate-200', 'text-gray-700 dark:text-slate-200')} `}>
                    {review.content}
                  </p>
                  {review.images && review.images.length > 0 && (
                    <ImageGallery images={review.images} />
                  )}
                </div>
                {user?.id === review.user_id && (
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => setEditingReview(review)}
                      className={`p-2 ${themeClass('text-black dark:text-slate-100 hover:bg-yellow-100 dark:hover:bg-slate-700 rounded-[5px] border border-transparent hover:border-black dark:hover:border-slate-600', 'text-gray-400 dark:text-slate-500 hover:text-green-700 dark:hover:text-green-400 hover:bg-green-50 dark:hover:bg-green-950/40 rounded-lg')} transition-colors`}
                      aria-label="수정"
                    >
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                      </svg>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDelete(review.id)}
                      className={`p-2 ${themeClass('text-red-500 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-950/40 rounded-[5px] border border-transparent hover:border-black dark:hover:border-slate-600', 'text-gray-400 dark:text-slate-500 hover:text-red-500 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 rounded-lg')} transition-colors`}
                      aria-label="삭제"
                    >
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                      </svg>
                    </button>
                  </div>
                )}
              </div>
            )}
          </article>
        ))}
      </div>
    </>
  );
}
