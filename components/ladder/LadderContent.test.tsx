import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import LadderContent from './LadderContent';

let profile: { ladder_opt_in: boolean } | null;
let players: { user_id: string }[] = [];
let total = 0;
const mutateProfile = vi.fn();
vi.mock('react-simple-pull-to-refresh', () => ({ default: ({ children }: { children: React.ReactNode }) => children }));
vi.mock('@/components/profile/ProfileGate', () => ({ default: ({ children }: { children: React.ReactNode }) => children }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' }, loading: false }) }));
vi.mock('@/lib/cn', () => ({
  useThemeClass: () => (_neo: string, minimal: string) => minimal,
  cn: (...v: unknown[]) => v.filter(Boolean).join(' '),
}));
vi.mock('@/lib/hooks/useLeaderboard', () => ({ useLeaderboard: () => ({ players, total, isLoading: false, mutate: vi.fn() }) }));
vi.mock('@/lib/hooks/useEloHistory', () => ({ useEloHistory: () => ({ history: [], mutate: vi.fn() }) }));
vi.mock('@/lib/hooks/useLadderProfile', () => ({ useLadderProfile: () => ({ profile, isLoading: false, mutate: mutateProfile }) }));
vi.mock('@/components/ladder/RankCard', () => ({ default: ({ player, isCurrentUser }: { player: { user_id: string }; isCurrentUser?: boolean }) => <p>{`${player.user_id}:${Boolean(isCurrentUser)}`}</p> }));

const send = vi.fn(async (_url: string, _init: RequestInit) => ({ ok: true }));
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('fetch', send);
});
const sent = () => JSON.parse(String(send.mock.calls[0][1].body));

// 프로필을 방금 만든 회원은 그전에 읽은 '프로필 없음'이 남아 있다.
it.each([[null], [{ ladder_opt_in: false }]])('joins the ladder when the loaded profile is %j', async (loaded) => {
  profile = loaded;
  render(<LadderContent />);
  fireEvent.click(screen.getByRole('button', { name: '지금 참여하기' }));
  await waitFor(() => expect(mutateProfile).toHaveBeenCalled());
  expect(sent()).toEqual({ ladder_opt_in: true });
});

it('leaves the ladder', async () => {
  profile = { ladder_opt_in: true };
  render(<LadderContent />);
  fireEvent.click(screen.getByRole('button', { name: '래더 시스템 탈퇴' }));
  await waitFor(() => expect(mutateProfile).toHaveBeenCalled());
  expect(sent()).toEqual({ ladder_opt_in: false });
});

it('순위표에서 내 카드만 강조한다', () => {
  profile = null; // 내 래더 정보를 받지 못해도 강조한다
  players = [{ user_id: 'other' }, { user_id: 'me' }];
  render(<LadderContent />);
  expect(screen.getByText('other:false')).toBeTruthy();
  expect(screen.getByText('me:true')).toBeTruthy();
});

it('회원의 지역을 받지 않으므로 지역 필터를 보여주지 않는다', () => {
  profile = null;
  render(<LadderContent />);
  expect(screen.queryByText('모든 지역')).toBeNull();
  expect(screen.queryByRole('combobox')).toBeNull();
});

it('쪽을 넘기면 순위표의 처음을 보여준다', () => {
  total = 120;
  players = [{ user_id: 'other' }];
  const scroll = vi.fn();
  Element.prototype.scrollIntoView = scroll;
  render(<LadderContent />);
  expect(scroll).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: '다음' }));
  expect(scroll).toHaveBeenCalledTimes(1);
  expect(scroll.mock.contexts[0]).toContainElement(screen.getByText('other:false'));
});
