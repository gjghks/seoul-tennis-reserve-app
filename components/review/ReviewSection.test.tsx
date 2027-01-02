import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('@/lib/cn', () => ({ useThemeClass: () => (_: string, min: string) => min, cn: (...c: unknown[]) => c.filter(Boolean).join(' ') }));
vi.mock('@/contexts/ThemeContext', () => ({ useTheme: () => ({ isNeoBrutalism: false }) }));
vi.mock('./ReviewForm', () => ({ default: ({ onReviewAdded }: { onReviewAdded: () => void }) => <button type="button" onClick={onReviewAdded}>등록됨</button> }));
vi.mock('./ReviewList', () => ({ default: () => null }));

import ReviewSection from './ReviewSection';

const fetchMock = vi.fn();
beforeEach(() => { vi.stubGlobal('fetch', fetchMock.mockReset()); });
afterEach(() => vi.unstubAllGlobals());
const show = () => render(<ReviewSection courtId="c1" courtName="코트" district="송파구" placeName="시설" />);

it('후기를 받기 전이나 받지 못했을 때는 0개라고 하지 않는다', async () => {
  let finish = (_: Response) => {};
  fetchMock.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
  show();
  expect(screen.queryByText(/0개 후기/)).toBeNull();
  await act(async () => finish(Response.json({}, { status: 500 })));
  expect(screen.getByText('후기를 불러올 수 없습니다')).toBeTruthy();
  expect(screen.queryByText(/0개 후기/)).toBeNull();
});

it('후기가 정말 없으면 0개라고 하고, 받은 후기는 새로고침에 실패해도 남긴다', async () => {
  fetchMock.mockImplementation(async () => Response.json({ reviews: [] }));
  const { unmount } = show();
  await screen.findByText(/0개 후기/);
  unmount();
  fetchMock.mockImplementation(async () => Response.json({ reviews: [{ id: 'r', rating: 4, created_at: '2027-01-01T00:00:00Z' }] }));
  show();
  await screen.findByText(/1개 후기/);
  fetchMock.mockImplementation(async () => Response.json({}, { status: 500 }));
  await act(async () => screen.getByRole('button', { name: '등록됨' }).click());
  expect(screen.getByText(/1개 후기/)).toBeTruthy();
});
