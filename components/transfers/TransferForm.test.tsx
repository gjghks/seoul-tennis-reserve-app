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

it('양도가가 원가보다 비싸면 이유를 알리고 보내지 않는다', () => {
  const send = vi.fn();
  vi.stubGlobal('fetch', send);
  vi.stubGlobal('alert', vi.fn());
  const { container } = render(<TransferForm />);
  fireEvent.change(screen.getByLabelText(/양도가/), { target: { value: '15000' } });
  expect(screen.queryByRole('alert')).toBeNull(); // 원가를 아직 적지 않았다
  fireEvent.blur(screen.getByLabelText(/양도가/));
  fireEvent.change(screen.getByLabelText(/원가/), { target: { value: '1' } });
  expect(screen.queryByRole('alert')).toBeNull(); // 아직 입력하는 중이다
  fireEvent.change(screen.getByLabelText(/원가/), { target: { value: '10000' } });
  fireEvent.blur(screen.getByLabelText(/원가/));
  expect(screen.getByRole('alert')).toHaveTextContent('양도가는 원가보다 비쌀 수 없습니다.');
  expect(screen.getByLabelText(/양도가/)).toBeInvalid();
  fireEvent.submit(container.querySelector('form')!);
  expect(send).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('checkbox', { name: '무료 나눔' }));
  expect(screen.queryByRole('alert')).toBeNull();
  vi.unstubAllGlobals();
});

it('원가가 0원이면 양도가가 아니라 원가 칸을 잘못됐다고 표시한다', () => {
  render(<TransferForm />);
  fireEvent.change(screen.getByLabelText(/원가/), { target: { value: '0' } });
  fireEvent.change(screen.getByLabelText(/양도가/), { target: { value: '5000' } });
  fireEvent.blur(screen.getByLabelText(/양도가/));
  expect(screen.getByLabelText(/원가/)).toBeInvalid();
  expect(screen.getByLabelText(/원가/)).toHaveAccessibleDescription('원가를 입력해주세요.');
  expect(screen.getByLabelText(/양도가/)).toBeValid();
});
