import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import TransferForm from './TransferForm';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' }, loading: false }) }));
vi.mock('@/components/profile/ProfileGate', () => ({ default: ({ children }: { children: React.ReactNode }) => children }));
vi.mock('@/lib/hooks/useRefreshLists', () => ({ useRefreshLists: () => vi.fn() }));
vi.mock('@/lib/cn', () => ({
  useThemeClass: () => (_neo: string, minimal: string) => minimal,
  cn: (...v: unknown[]) => v.filter(Boolean).join(' '),
}));

it('requires a contact, whichever kind is chosen', () => {
  render(<TransferForm />);
  expect(screen.getByRole('textbox', { name: '카카오톡 ID' })).toBeRequired();
  fireEvent.click(screen.getByRole('radio', { name: '전화번호' }));
  expect(screen.getByRole('textbox', { name: '전화번호' })).toBeRequired();
});

it('accepts no more text than the server does', () => {
  render(<TransferForm />);
  expect(screen.getByLabelText(/제목/)).toHaveAttribute('maxlength', '100');
  expect(screen.getByLabelText('상세 내용')).toHaveAttribute('maxlength', '500');
});
