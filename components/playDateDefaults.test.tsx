import { render } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import MatchingPostForm from './matching/MatchingPostForm';
import TransferForm from './transfers/TransferForm';
import TournamentForm from './tournament/TournamentForm';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), back: vi.fn() }), usePathname: () => '/transfers/new' }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' }, loading: false }) }));
vi.mock('@/contexts/ToastContext', () => ({ useToast: () => ({ showToast: vi.fn() }) }));
vi.mock('@/lib/cn', () => ({
  useThemeClass: () => (_neo: string, minimal: string) => minimal,
  cn: (...v: unknown[]) => v.filter(Boolean).join(' '),
}));

// SWR처럼 같은 객체를 돌려준다. 매번 새로 만들면 ProfileGate가 끝없이 다시 그려진다.
const profile = { nickname: '닉', ntrp_rating: 3 };
vi.mock('@/lib/hooks/useUserProfile', () => ({ useUserProfile: () => ({ profile, isLoading: false }) }));
vi.mock('@/lib/hooks/useTennisProfile', () => ({ useTennisProfile: () => ({ profile, isLoading: false }) }));

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-31T23:30:00Z') }); // 2027-01-01 08:30 KST
});
afterEach(() => vi.useRealTimers());

it.each([
  ['matching', MatchingPostForm],
  ['transfer', TransferForm],
  ['tournament', TournamentForm],
])('%s form defaults to today in KST before 09:00', (_name, Form) => {
  const { container } = render(<Form />);
  expect(container.querySelector<HTMLInputElement>('input[type="date"]')?.value).toBe('2027-01-01');
});
