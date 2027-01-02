import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: null }) }));
vi.mock('@/contexts/ToastContext', () => ({ useToast: () => ({ showToast: vi.fn() }) }));
vi.mock('@/lib/supabase', () => ({ supabase: {} }));
vi.mock('@/lib/cn', () => ({ useThemeClass: () => (_: string, minimal: string) => minimal }));
vi.mock('./ReviewForm', () => ({ default: () => null }));
vi.mock('next/image', () => ({ default: ({ src, alt }: { src: string; alt: string }) => <span role="img" aria-label={alt} data-src={src} /> }));

import ReviewList, { type Review } from './ReviewList';

const review: Review = {
  id: 'r1', user_id: 'u1', court_id: 'c1', place_name: null, court_name: '코트', district: '송파구', rating: 5, content: '좋아요',
  images: ['https://example.com/1.webp', 'https://example.com/2.webp'], created_at: '2027-01-01T00:00:00Z', updated_at: '2027-01-01T00:00:00Z',
};
const showModal = vi.fn(function (this: HTMLDialogElement) { this.open = true; });

beforeEach(() => {
  showModal.mockClear();
  // jsdom에는 showModal과 close가 없다.
  HTMLDialogElement.prototype.showModal = showModal;
  HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event('close')); };
  render(<ReviewList reviews={[review]} onReviewDeleted={vi.fn()} />);
});

const openFirst = () => {
  const thumbnail = screen.getByRole('button', { name: '후기 이미지 1' });
  fireEvent.click(thumbnail);
  return thumbnail;
};

it('사진은 예약 바 위에 뜨는 모달로 열리고, 닫아도 누른 사진 버튼이 그대로 남는다', () => {
  const thumbnail = openFirst();
  expect(showModal).toHaveBeenCalledTimes(1);
  expect(screen.getByText('1 / 2')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '닫기' }));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(thumbnail.isConnected).toBe(true);
  expect(document.body.style.overflow).toBe('');
});

it('다음 사진으로 넘겨도 버튼이 새로 만들어지지 않아 초점이 남는다', () => {
  openFirst();
  const next = screen.getByRole('button', { name: '다음 이미지' });
  next.focus();
  fireEvent.click(next);
  expect(screen.getByText('2 / 2')).toBeTruthy();
  expect(document.activeElement).toBe(next);
});

it('방향키로 사진을 넘긴다', () => {
  openFirst();
  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'ArrowLeft' });
  expect(screen.getByText('2 / 2')).toBeTruthy();
  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'ArrowRight' });
  expect(screen.getByText('1 / 2')).toBeTruthy();
});
