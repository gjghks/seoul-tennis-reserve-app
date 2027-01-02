import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useEffect, useState } from 'react';
import { expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ showToast: vi.fn(), removeLocal: vi.fn(), error: null as unknown, courts: [] as unknown[], matching: { total: 0 } as object, transfers: { total: 0 } as object, fav: { id: 'f1', user_id: 'me', svc_id: 'S1', svc_name: '정릉테니스장', district: '성북구', place_name: null as string | null, created_at: '2026-12-01T00:00:00Z' }, user: { id: 'me', user_metadata: {}, app_metadata: {} } as object | null }));
// 프로필만 대신 그린다. 나머지 나눠 받는 부분은 비워 둔다.
function Profile({ onEditingChange }: { onEditingChange: (editing: boolean) => void }) {
  const [editing, setEditing] = useState(false);
  useEffect(() => onEditingChange(editing), [editing, onEditingChange]);
  return <><button type="button" onClick={() => setEditing(!editing)}>프로필 수정</button>{editing && <input aria-label="소개" />}</>;
}
vi.mock('next/dynamic', () => ({ default: (load: () => unknown) => (String(load).includes('UnifiedProfileSection') ? Profile : () => null) }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: m.user, loading: false }) }));
vi.mock('@/contexts/ThemeContext', () => ({ useTheme: () => ({ isNeoBrutalism: false }) }));
vi.mock('@/contexts/ToastContext', () => ({ useToast: () => ({ showToast: m.showToast }) }));
vi.mock('@/contexts/TennisDataContext', () => ({ useTennisData: () => ({ courts: m.courts }) }));
vi.mock('@/lib/cn', () => ({ useThemeClass: () => (_: string, min: string) => min, cn: (...c: unknown[]) => c.filter(Boolean).join(' ') }));
vi.mock('@/lib/hooks/useRecentCourts', () => ({ useRecentCourts: () => ({ recentCourts: [], clearRecentCourts: vi.fn(), isHydrated: true }) }));
vi.mock('@/lib/hooks/useMatchingPosts', () => ({ useMatchingPosts: () => m.matching }));
vi.mock('@/lib/hooks/useTransfers', () => ({ useTransfers: () => m.transfers }));
vi.mock('@/lib/supabase', () => ({
  supabase: { from: () => ({ delete: () => ({ eq: () => ({ in: async () => ({ error: m.error }) }) }) }) },
}));
vi.mock('@/hooks/useFavorites', async (original) => ({
  ...(await original<typeof import('@/hooks/useFavorites')>()),
  useFavorites: () => ({
    favorites: [m.fav],
    loading: false, error: undefined, refetch: vi.fn(), removeLocal: m.removeLocal,
  }),
}));

import MyPage from './page';

it('즐겨찾기를 지우지 못하면 알려 준다', async () => {
  m.error = { message: 'x' };
  render(<MyPage />);
  fireEvent.click(screen.getByRole('button', { name: /즐겨찾기.*(삭제|제거|해제)/ }));
  await waitFor(() => expect(m.showToast).toHaveBeenCalledWith(expect.stringContaining('못했습니다'), 'error'));
  expect(m.removeLocal).not.toHaveBeenCalled();
});

it.each([
  ['하나만 받지 못함', { total: 45 }, { total: 0, error: new Error('x') }, ['전체 45건', '불러오지 못함']],
  ['하나를 아직 받는 중', { total: 0, isLoading: true }, { total: 45 }, ['불러오는 중', '전체 45건']],
  ['둘 다 받지 못함', { total: 0, error: new Error('x') }, { total: 0, error: new Error('x') }, ['불러오지 못함', '불러오지 못함']],
  ['새로고침만 실패', { total: 3, error: new Error('x') }, { total: 0 }, ['전체 3건', '전체 0건']],
])('내 글 수를 모르면 0건이라고 하지 않는다: %s', (_, matching, transfers, texts) => {
  Object.assign(m, { matching, transfers });
  render(<MyPage />);
  const card = (name: RegExp) => screen.getByRole('link', { name }).textContent;
  expect(card(/내 매칭/)).toContain(texts[0]);
  expect(card(/내 양도/)).toContain(texts[1]);
});

it('쓴 글이 없으면 내 글 카드를 보여주지 않는다', () => {
  Object.assign(m, { matching: { total: 0 }, transfers: { total: 0 } });
  render(<MyPage />);
  expect(screen.queryByRole('link', { name: /내 매칭/ })).toBeNull();
});

it('저장한 예약이 없어져 같은 시설의 다른 예약을 열 때는 그렇다고 적는다', () => {
  m.fav = { ...m.fav, svc_id: 'OLD', svc_name: '삼청테니스장 코트이용(야간)', district: '종로구', place_name: '삼청테니스장' };
  const court = { SVCID: 'NEW', AREANM: '종로구', PLACENM: '삼청테니스장', SVCSTATNM: '접수중', RCPTBGNDT: '2027-01-01 00:00:00' };
  m.courts = [{ ...court, SVCNM: '삼청테니스장 코트이용(평일)' }];
  const { unmount } = render(<MyPage />);
  const link = screen.getByRole('link', { name: /야간/ });
  expect(link.getAttribute('href')).toContain('NEW');
  // 긴 시설 이름과 함께 잘리지 않도록 따로 적는다.
  expect(within(link).getByText('같은 시설의 다른 예약').className).not.toContain('truncate');
  unmount();
  m.courts = [{ ...court, SVCNM: '삼청테니스장 코트이용(야간)' }];
  render(<MyPage />);
  expect(screen.getByRole('link', { name: /야간/ }).textContent).not.toContain('다른 예약');
});

it('프로필을 고치는 중에 로그인이 풀려도 쓰던 내용이 남고, 고치지 않으면 프로필을 감춘다', () => {
  const user = m.user;
  const { rerender } = render(<MyPage />);
  const signIn = (next: object | null) => { m.user = next; rerender(<MyPage />); };
  fireEvent.click(screen.getByRole('button', { name: '프로필 수정' }));
  fireEvent.change(screen.getByLabelText('소개'), { target: { value: '새 소개' } });
  for (const next of [null, user]) {
    signIn(next);
    expect(screen.getByLabelText<HTMLInputElement>('소개').value).toBe('새 소개');
  }
  fireEvent.click(screen.getByRole('button', { name: '프로필 수정' }));
  signIn(null);
  expect(screen.queryByRole('button', { name: '프로필 수정' })).toBeNull();
  m.user = user;
});
