import { act, createEvent, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const user = vi.hoisted(() => ({ id: 'me' }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user }) }));
vi.mock('@/contexts/ToastContext', () => ({ useToast: () => ({ showToast: vi.fn() }) }));
vi.mock('@/lib/supabase', () => ({ supabase: { auth: { getSession: async () => ({ data: { session: null } }) } } }));
vi.mock('@/lib/cn', () => ({ useThemeClass: () => (_: string, min: string) => min }));
vi.mock('@/components/auth/LoginPrompt', () => ({ default: () => null }));
vi.mock('next/image', () => ({ default: ({ alt }: { alt: string }) => <span role="img" aria-label={alt} /> }));

import ReviewForm from './ReviewForm';
import type { Review } from './ReviewList';

const review: Review = {
  id: 'r1', user_id: 'me', court_id: 'c1', place_name: null, court_name: '코트', district: '송파구', rating: 5,
  content: '열 글자가 넘는 후기 내용입니다', images: ['https://example.com/1.webp'], created_at: '2027-01-01T00:00:00Z', updated_at: '2027-01-01T00:00:00Z',
};
const fetchMock = vi.fn();
beforeEach(() => { vi.stubGlobal('fetch', fetchMock.mockReset()); });
afterEach(() => vi.unstubAllGlobals());
const show = (editingReview?: Review) =>
  render(<ReviewForm courtId="c1" courtName="코트" district="송파구" placeName="시설" onReviewAdded={vi.fn()} editingReview={editingReview} onCancelEdit={editingReview && vi.fn()} />);

it.each([
  ['연결 끊김', async () => { throw new TypeError('Failed to fetch'); }, '네트워크 연결을 확인한 뒤 다시 시도해주세요.'],
  ['HTML 오류 화면', async () => new Response('<html>bad</html>', { status: 502 }), '후기 작성에 실패했습니다.'],
  ['서버 문구', async () => Response.json({ error: '이미 작성했습니다.' }, { status: 409 }), '이미 작성했습니다.'],
])('저장하지 못하면 한국어로 알리고 쓰던 글을 남긴다: %s', async (_, answer, message) => {
  fetchMock.mockImplementation(answer);
  show();
  const text = screen.getByLabelText<HTMLTextAreaElement>(/후기 내용/);
  fireEvent.change(text, { target: { value: review.content } });
  fireEvent.click(screen.getByRole('button', { name: '후기 등록' }));
  expect((await screen.findByRole('alert')).textContent).toBe(message);
  expect(text.value).toBe(review.content);
});

it('저장하는 동안에는 글과 사진을 바꾸거나 취소할 수 없다', async () => {
  let finish = (_: Response) => {};
  fetchMock.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
  show(review);
  const controls = () => [
    screen.getByLabelText(/후기 내용/), screen.getByLabelText('리뷰 사진 파일 선택'),
    ...['리뷰 사진 1 삭제', '3점 선택', '취소'].map((name) => screen.getByRole('button', { name })),
  ];
  for (const control of controls()) expect(control).toBeEnabled();
  fireEvent.click(screen.getByRole('button', { name: '후기 수정' }));
  await waitFor(() => expect(fetchMock).toHaveBeenCalled());
  for (const control of controls()) expect(control).toBeDisabled();

  const box = screen.getByLabelText('리뷰 사진 파일 선택').closest('label')!;
  const drop = createEvent.drop(box, { dataTransfer: { files: [new File(['x'], 'note.pdf', { type: 'application/pdf' })] } });
  fireEvent(box, drop);
  expect(drop.defaultPrevented).toBe(true);
  expect(screen.queryByRole('alert')).toBeNull();

  await act(async () => finish(Response.json({ review })));
  for (const control of controls()) expect(control).toBeEnabled();
});

it('사진 버튼에 키보드 초점이 오면 상자에 표시한다', () => {
  show();
  expect(screen.getByLabelText('리뷰 사진 파일 선택').closest('label')!.className).toContain('has-[:focus-visible]:outline-2');
});
