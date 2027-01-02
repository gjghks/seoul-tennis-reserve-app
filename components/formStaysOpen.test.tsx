import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import NewMatchingPage from '@/app/matching/new/page';
import NewRecordPage from '@/app/records/new/page';
import NewTournamentPage from '@/app/tournaments/new/page';

const auth = vi.hoisted(() => ({ user: null as { id: string } | null }));
// 실제 SWR처럼 같은 객체를 돌려준다.
const profiles = vi.hoisted(() => ({ me: { nickname: '가나' }, tennis: { ntrp_rating: 3 } }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: auth.user, loading: false }) }));
vi.mock('@/lib/cn', () => ({ useThemeClass: () => (_: string, minimal: string) => minimal, cn: (...c: unknown[]) => c.filter(Boolean).join(' ') }));
vi.mock('@/components/auth/LoginPrompt', () => ({ default: () => null }));
vi.mock('@/contexts/ToastContext', () => ({ useToast: () => ({ showToast: vi.fn() }) }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), back: vi.fn() }), usePathname: () => '/x/new' }));
vi.mock('@/lib/hooks/useUserProfile', () => ({ useUserProfile: () => ({ profile: auth.user ? profiles.me : undefined, mutate: vi.fn(), updateProfile: vi.fn() }) }));
vi.mock('@/lib/hooks/useTennisProfile', () => ({ useTennisProfile: () => ({ profile: auth.user ? profiles.tennis : undefined, mutate: vi.fn(), updateProfile: vi.fn() }) }));
const Draft = () => <input aria-label="초안" defaultValue="" />;
vi.mock('@/components/matching/MatchingPostForm', () => ({ default: () => <Draft /> }));
vi.mock('@/components/records/RecordForm', () => ({ default: () => <Draft /> }));
vi.mock('@/components/tournament/TournamentForm', () => ({ default: () => <Draft /> }));
beforeEach(() => { auth.user = { id: 'u' }; });

it.each([['매칭', NewMatchingPage], ['경기 기록', NewRecordPage], ['대회', NewTournamentPage]])('%s: 쓰는 중에 로그인이 풀려도 쓰던 내용이 남는다', (_, Page) => {
  const view = render(<Page />);
  fireEvent.change(screen.getByLabelText('초안'), { target: { value: '쓰던 글' } });
  auth.user = null;
  view.rerender(<Page />);
  expect((screen.getByLabelText('초안') as HTMLInputElement).value).toBe('쓰던 글');
  expect(screen.getByRole('alert').textContent).toContain('로그인이 풀렸습니다');
  auth.user = { id: 'u' };
  view.rerender(<Page />);
  expect((screen.getByLabelText('초안') as HTMLInputElement).value).toBe('쓰던 글');
  expect(screen.queryByRole('alert')).toBeNull();
});
it('처음부터 로그인하지 않았으면 로그인 안내만 보인다', () => {
  auth.user = null;
  render(<NewMatchingPage />);
  expect(screen.queryByLabelText('초안')).toBeNull();
  expect(screen.getByText('로그인이 필요합니다')).toBeTruthy();
});
