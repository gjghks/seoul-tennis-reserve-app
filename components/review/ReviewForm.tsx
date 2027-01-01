'use client';

import { useState, useRef, useCallback, useEffect } from 'react';
import Image from 'next/image';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { supabase } from '@/lib/supabase';
import LoginPrompt from '@/components/auth/LoginPrompt';
import { compressImage, generateImagePath, getPublicUrl } from '@/lib/imageUtils';
import { useThemeClass } from '@/lib/cn';
import Spinner from '@/components/ui/Spinner';
import type { Review } from './ReviewList';

const MAX_IMAGES = 3;
const MAX_FILE_SIZE = 5 * 1024 * 1024;

interface ImagePreview {
  id: string;
  file?: File;
  preview: string;
  existingUrl?: string;
  isLocal?: boolean;
  uploading?: boolean;
  error?: string;
}

interface ReviewFormProps {
  courtId: string;
  courtName: string;
  district: string;
  placeName: string;
  onReviewAdded: () => void;
  editingReview?: Review;
  onCancelEdit?: () => void;
}

function toExistingImagePreviews(review?: Review): ImagePreview[] {
  return (review?.images || []).map((url, index) => ({
    id: `existing-${review?.id || 'new'}-${index}`,
    preview: url,
    existingUrl: url,
    isLocal: false,
  }));
}

function revokeLocalPreviews(list: ImagePreview[]) {
  for (const image of list) {
    if (image.isLocal) {
      URL.revokeObjectURL(image.preview);
    }
  }
}

export default function ReviewForm({
  courtId,
  courtName,
  district,
  placeName,
  onReviewAdded,
  editingReview,
  onCancelEdit,
}: ReviewFormProps) {
  const { user } = useAuth();
  const { showToast } = useToast();
  const themeClass = useThemeClass();
  const [rating, setRating] = useState(editingReview?.rating ?? 5);
  const [content, setContent] = useState(editingReview?.content ?? '');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showLoginPrompt, setShowLoginPrompt] = useState(false);
  const [images, setImages] = useState<ImagePreview[]>(toExistingImagePreviews(editingReview));
  const [uploadProgress, setUploadProgress] = useState<string | null>(null);
  const [validationErrors, setValidationErrors] = useState<Record<string, string>>({});
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setRating(editingReview?.rating ?? 5);
    setContent(editingReview?.content ?? '');
    setImages((previous) => {
      revokeLocalPreviews(previous);
      return toExistingImagePreviews(editingReview);
    });
    setError(null);
  }, [editingReview]);

  const handleFileSelect = useCallback(async (files: FileList | null) => {
    if (!files || files.length === 0) return;

    const remainingSlots = MAX_IMAGES - images.length;
    if (remainingSlots <= 0) {
      setError(`최대 ${MAX_IMAGES}장까지만 업로드할 수 있습니다.`);
      return;
    }

    const filesToAdd = Array.from(files).slice(0, remainingSlots);
    const newImages: ImagePreview[] = [];

    for (const file of filesToAdd) {
      if (file.size > MAX_FILE_SIZE) {
        setError(`${file.name}: 파일 크기가 5MB를 초과합니다.`);
        continue;
      }

      if (!file.type.startsWith('image/')) {
        setError(`${file.name}: 이미지 파일만 업로드 가능합니다.`);
        continue;
      }

      const preview = URL.createObjectURL(file);
      newImages.push({
        id: `${Date.now()}-${Math.random().toString(36).substring(2, 11)}`,
        file,
        preview,
        isLocal: true,
      });
    }

    if (newImages.length > 0) {
      setImages((prev) => [...prev, ...newImages]);
      setError(null);
    }

    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }, [images.length]);

  const handleRemoveImage = useCallback((id: string) => {
    setImages((prev) => {
      const imageToRemove = prev.find((img) => img.id === id);
      if (imageToRemove?.isLocal) {
        URL.revokeObjectURL(imageToRemove.preview);
      }
      return prev.filter((img) => img.id !== id);
    });
  }, []);

  const handleDrop = useCallback((e: React.DragEvent<HTMLElement>) => {
    e.preventDefault();
    e.stopPropagation();
    handleFileSelect(e.dataTransfer.files);
  }, [handleFileSelect]);

  const handleDragOver = useCallback((e: React.DragEvent<HTMLElement>) => {
    e.preventDefault();
    e.stopPropagation();
  }, []);

  const uploadImages = async (): Promise<string[]> => {
    if (images.length === 0 || !user) return [];

    const uploadedUrls: string[] = [];
    setUploadProgress(`이미지 압축 중... (0/${images.length})`);

    for (let i = 0; i < images.length; i++) {
      const img = images[i];

      if (!img.file && img.existingUrl) {
        uploadedUrls.push(img.existingUrl);
        continue;
      }

      if (!img.file) {
        continue;
      }

      setUploadProgress(`이미지 압축 중... (${i + 1}/${images.length})`);

      const compressed = await compressImage(img.file);
      const path = generateImagePath(user.id, img.file.name.replace(/\.[^.]+$/, '.webp'));

      setUploadProgress(`업로드 중... (${i + 1}/${images.length})`);

      const { error: uploadError } = await supabase.storage
        .from('review-images')
        .upload(path, compressed.blob, {
          contentType: 'image/webp',
          upsert: false,
        });

      if (uploadError) {
        throw new Error(`이미지 업로드 실패: ${img.file.name}`);
      }

      const publicUrl = getPublicUrl(
        'review-images',
        path,
        process.env.NEXT_PUBLIC_SUPABASE_URL!
      );
      uploadedUrls.push(publicUrl);
    }

    setUploadProgress(null);
    return uploadedUrls;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!user) {
      setShowLoginPrompt(true);
      return;
    }

    const newErrors: Record<string, string> = {};
    
    if (content.length < 10) {
      newErrors.content = '후기는 10자 이상 작성해주세요.';
      setError('후기는 10자 이상 작성해주세요.');
    }
    
    setValidationErrors(newErrors);
    if (Object.keys(newErrors).length > 0) {
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      const imageUrls = await uploadImages();

      const { data: { session } } = await supabase.auth.getSession();

      const requestBody = editingReview
        ? {
          id: editingReview.id,
          rating,
          content,
          images: imageUrls,
        }
        : {
          court_id: courtId,
          court_name: courtName,
          district,
          place_name: placeName,
          rating,
          content,
          images: imageUrls,
        };

      const res = await fetch('/api/reviews', {
        method: editingReview ? 'PUT' : 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${session?.access_token}`,
        },
        body: JSON.stringify(requestBody),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || `후기 ${editingReview ? '수정' : '작성'}에 실패했습니다.`);
      }

      if (!editingReview) {
        setContent('');
        setRating(5);
        revokeLocalPreviews(images);
        setImages([]);
        showToast('후기가 등록되었습니다.', 'success');
      } else {
        revokeLocalPreviews(images);
        showToast('후기가 수정되었습니다.', 'success');
      }

      onReviewAdded();
      onCancelEdit?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : `후기 ${editingReview ? '수정' : '작성'}에 실패했습니다.`);
    } finally {
      setIsSubmitting(false);
      setUploadProgress(null);
    }
  };

  const StarButton = ({ value }: { value: number }) => (
    <button
      type="button"
      onClick={() => setRating(value)}
      className={`text-2xl transition-colors ${
        value <= rating ? 'text-yellow-400' : 'text-gray-300 dark:text-slate-600'
      } hover:scale-110`}
      aria-label={`${value}점 선택`}
      aria-pressed={value <= rating}
    >
      ★
    </button>
  );

  if (!user) {
    return (
      <>
        <div className={`p-4 text-center ${themeClass('bg-gray-100 dark:bg-slate-800 border-2 border-black dark:border-slate-700 rounded-[5px]', 'bg-gray-50 dark:bg-slate-900 rounded-xl')} `}>
          <p className={themeClass('text-black/70 dark:text-slate-300 font-medium', 'text-gray-500 dark:text-slate-400')}>
            후기를 작성하려면{' '}
            <button
              type="button"
              onClick={() => setShowLoginPrompt(true)}
              className={themeClass('text-[#22c55e] font-bold underline underline-offset-2', 'text-green-700 dark:text-green-400 font-medium hover:underline')}
            >
              로그인
            </button>
            이 필요합니다.
          </p>
        </div>
        <LoginPrompt
          isOpen={showLoginPrompt}
          onClose={() => setShowLoginPrompt(false)}
          message={editingReview ? '후기를 수정하려면 로그인해주세요.' : '후기를 작성하려면 로그인해주세요.'}
        />
      </>
    );
  }

  return (
    <form onSubmit={handleSubmit} className={`p-4 ${themeClass('bg-white dark:bg-slate-800 border-2 border-black dark:border-slate-700 rounded-[5px] shadow-[4px_4px_0px_0px_#000] dark:shadow-[4px_4px_0px_0px_#f1f3f8]', 'bg-white dark:bg-slate-800 rounded-xl border border-gray-100 dark:border-slate-700 shadow-sm')} `}>
      <fieldset className="mb-4 border-none p-0 m-0">
        <legend className={`mb-2 ${themeClass('font-bold text-black dark:text-slate-100', 'font-medium text-gray-700 dark:text-slate-200')} `}>
          평점 <span className="text-red-500">*</span>
        </legend>
        <div className="flex gap-1">
          {[1, 2, 3, 4, 5].map((value) => (
            <StarButton key={value} value={value} />
          ))}
          <span className={`ml-2 ${themeClass('font-bold dark:text-slate-100', 'text-gray-600 dark:text-slate-300')} `} aria-live="polite">
            {rating}점
          </span>
        </div>
      </fieldset>

      <div className="mb-4">
        <label htmlFor="review-content" className={`block mb-2 ${themeClass('font-bold text-black dark:text-slate-100', 'font-medium text-gray-700 dark:text-slate-200')} `}>
          후기 내용 <span className="text-red-500">*</span>
        </label>
        <textarea
          id="review-content"
          value={content}
          onChange={(e) => setContent(e.target.value)}
          placeholder="이 테니스장에 대한 후기를 작성해주세요. (10자 이상)"
          maxLength={500}
          rows={4}
          required
          aria-invalid={!!validationErrors.content}
          aria-describedby={validationErrors.content ? 'review-content-error' : 'review-content-count'}
          className={`w-full p-3 resize-none ${themeClass('border-2 border-black dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 rounded-[5px] focus:outline-none focus:ring-2 focus:ring-[#22c55e] focus:ring-offset-2', 'border border-gray-200 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-green-500 focus:border-transparent')}`}
        />
        {validationErrors.content && (
          <p id="review-content-error" className="text-red-500 text-xs mt-1" role="alert">
            {validationErrors.content}
          </p>
        )}
        <div id="review-content-count" className={`text-right text-sm mt-1 ${themeClass('text-black/60 dark:text-slate-400', 'text-gray-400 dark:text-slate-500')} `}>
          {content.length}/500
        </div>
      </div>

      <div className="mb-4">
        <span className={`block mb-2 ${themeClass('font-bold text-black dark:text-slate-100', 'font-medium text-gray-700 dark:text-slate-200')} `}>
          사진 첨부 <span className={themeClass('text-black/60 dark:text-slate-400 font-normal', 'text-gray-400 dark:text-slate-500 font-normal')}>(선택, 최대 {MAX_IMAGES}장)</span>
        </span>

        <label
          onDrop={handleDrop}
          onDragOver={handleDragOver}
          className={`relative block border-2 border-dashed rounded-lg p-4 text-center transition-colors ${themeClass('border-black/30 dark:border-slate-600 hover:border-black/60 dark:hover:border-slate-500 bg-gray-50 dark:bg-slate-900', 'border-gray-200 dark:border-slate-700 hover:border-gray-400 dark:hover:border-slate-500 bg-gray-50 dark:bg-slate-900')} ${images.length >= MAX_IMAGES ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
          aria-label="리뷰 사진 추가 (최대 3장, 각 5MB 이하)"
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            onChange={(e) => handleFileSelect(e.target.files)}
            className="sr-only"
            disabled={images.length >= MAX_IMAGES}
            aria-label="리뷰 사진 파일 선택"
          />
          <div className="flex flex-col items-center gap-2">
            <svg className={`w-8 h-8 ${themeClass('text-black/60 dark:text-slate-400', 'text-gray-400 dark:text-slate-500')}`} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
            </svg>
            <p className={`text-sm ${themeClass('text-black/60 dark:text-slate-400', 'text-gray-500 dark:text-slate-400')} `}>
              클릭하거나 이미지를 드래그하세요
            </p>
            <p className={`text-xs ${themeClass('text-black/60 dark:text-slate-400', 'text-gray-400 dark:text-slate-500')} `}>
              JPG, PNG, WebP (최대 5MB)
            </p>
          </div>
        </label>

        {images.length > 0 && (
          <div className="mt-3 grid grid-cols-3 gap-2">
            {images.map((img, index) => (
              <div
                key={img.id}
                className={`relative aspect-square rounded-lg overflow-hidden ${themeClass('border-2 border-black dark:border-slate-700', 'border border-gray-200 dark:border-slate-700')}`}
              >
                <Image
                   src={img.preview}
                   alt={`리뷰 사진 ${index + 1}`}
                   fill
                   sizes="(max-width: 768px) 100vw, 33vw"
                   unoptimized
                   className="object-cover"
                 />
                <button
                  type="button"
                  onClick={() => handleRemoveImage(img.id)}
                  className={`absolute top-1 right-1 w-6 h-6 flex items-center justify-center rounded-full transition-colors ${themeClass('bg-black text-white hover:bg-red-600', 'bg-black/50 text-white hover:bg-red-500')}`}
                  aria-label={`리뷰 사진 ${index + 1} 삭제`}
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
                {img.uploading && (
                  <div className="absolute inset-0 bg-black/50 flex items-center justify-center">
                    <div className="w-6 h-6 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {uploadProgress && (
        <div className={`mb-4 p-3 text-sm flex items-center gap-2 ${themeClass('bg-blue-100 dark:bg-blue-950/40 border-2 border-black dark:border-slate-700 rounded-[5px] text-blue-700 dark:text-blue-300 font-medium', 'bg-blue-50 dark:bg-blue-950/40 rounded-lg text-blue-600 dark:text-blue-300')} `}>
          <div className="w-4 h-4 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" />
          {uploadProgress}
        </div>
      )}

      {error && (
        <div role="alert" className={`mb-4 p-3 text-sm ${themeClass('bg-red-100 dark:bg-red-950/40 border-2 border-black dark:border-slate-700 rounded-[5px] text-red-700 dark:text-red-300 font-medium', 'bg-red-50 dark:bg-red-950/40 rounded-lg text-red-600 dark:text-red-300')} `}>
          {error}
        </div>
      )}

      <div className="flex gap-2">
        {editingReview && (
          <button
            type="button"
            onClick={onCancelEdit}
            className={themeClass(
              'py-3 px-4 font-bold border-2 border-black dark:border-slate-700 rounded-[5px] bg-white dark:bg-slate-800 text-black dark:text-slate-100 hover:bg-gray-100 dark:hover:bg-slate-700 transition-colors',
              'py-3 px-4 rounded-lg border border-gray-200 dark:border-slate-700 text-gray-600 dark:text-slate-300 hover:bg-gray-50 dark:hover:bg-slate-800 transition-colors'
            )}
          >
            취소
          </button>
        )}

        <button
          type="submit"
          disabled={isSubmitting || content.length < 10}
          className={themeClass(
            `py-3 font-bold transition-all ${editingReview ? 'flex-1' : 'w-full'} border-2 border-black rounded-[5px] ${
              isSubmitting || content.length < 10
                ? 'bg-gray-200 dark:bg-slate-700 text-black/60 dark:text-slate-400 cursor-not-allowed'
                : 'bg-[#22c55e] text-black shadow-[3px_3px_0px_0px_#000] hover:translate-x-[3px] hover:translate-y-[3px] hover:shadow-none'
            }`,
            `py-3 font-bold transition-all ${editingReview ? 'flex-1' : 'w-full'} rounded-lg ${
              isSubmitting || content.length < 10
                ? 'bg-gray-200 dark:bg-slate-700 text-gray-400 dark:text-slate-500 cursor-not-allowed'
                : 'bg-green-600 text-white hover:bg-green-700'
            }`
          )}
        >
          {isSubmitting ? (
            <span>
              <Spinner className="inline mr-1" />
              {editingReview ? '수정 중...' : '등록 중...'}
            </span>
          ) : (editingReview ? '후기 수정' : '후기 등록')}
        </button>
      </div>
    </form>
  );
}
