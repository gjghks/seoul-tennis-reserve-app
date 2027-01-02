import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { EDITS_LOST_MESSAGE } from '@/lib/hooks/useCreateRequest';
import TransferForm from './TransferForm';

const push = vi.fn();
const toast = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
vi.mock('@/contexts/ToastContext', () => ({ useToast: () => ({ showToast: toast }) }));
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

it('등록한 뒤에는 화면이 바뀔 때까지 다시 보내지 못하고, 실패하면 다시 누를 수 있다', async () => {
  const send = vi.fn().mockResolvedValueOnce({ ok: false, json: async () => ({ error: '실패' }) }).mockResolvedValue({ ok: true, json: async () => ({ transfer: { id: 't' } }) });
  vi.stubGlobal('fetch', send);
  vi.stubGlobal('alert', vi.fn());
  const { container } = render(<TransferForm />);
  const form = container.querySelector('form')!;
  fireEvent.submit(form);
  await waitFor(() => expect(screen.getByRole('button', { name: '양도글 등록' })).toBeEnabled());
  expect(toast).not.toHaveBeenCalled();
  fireEvent.submit(form);
  await waitFor(() => expect(push).toHaveBeenCalledWith('/transfers'));
  expect(toast).toHaveBeenCalledWith('양도글이 등록되었습니다.', 'success');
  expect(screen.getByRole('button', { name: '등록 중...' })).toBeDisabled();
  fireEvent.submit(form);
  expect(send).toHaveBeenCalledTimes(2);
  vi.unstubAllGlobals();
});

it('글을 쓰기 전에 양도를 금지하는 코트가 많다고 알리고, 금지하는 코트를 예로 들지 않는다', () => {
  const { container } = render(<TransferForm />);
  expect(screen.getByRole('note')).toHaveTextContent('예약 양도를 금지');
  expect(container.innerHTML).not.toContain('보라매');
});

it('답을 받지 못하면 한국어로 알리고, 다시 보낼 때 같은 번호를 쓴다', async () => {
  const send = vi.fn()
    .mockRejectedValueOnce(new TypeError('Failed to fetch'))
    .mockResolvedValueOnce(new Response('<html>bad</html>', { status: 502 }))
    .mockResolvedValue(Response.json({ transfer: { id: 't' } }, { status: 201 }));
  const alertMock = vi.fn();
  vi.stubGlobal('fetch', send);
  vi.stubGlobal('alert', alertMock);
  push.mockClear();
  const { container } = render(<TransferForm />);
  const form = container.querySelector('form')!;
  for (const message of ['네트워크 연결을 확인한 뒤 다시 시도해주세요.', '등록에 실패했습니다.']) {
    fireEvent.submit(form);
    await waitFor(() => expect(alertMock).toHaveBeenLastCalledWith(message));
  }
  fireEvent.submit(form);
  await waitFor(() => expect(push).toHaveBeenCalledWith('/transfers'));
  const ids = send.mock.calls.map(([, init]) => JSON.parse(init.body).request_id);
  expect(ids[0]).toMatch(/^[0-9a-f-]{36}$/);
  expect(new Set(ids).size).toBe(1);
  vi.unstubAllGlobals();
});

it('앞서 보낸 글이 이미 저장된 뒤에 고친 내용은 반영되지 않았다고 알리고 그 글을 연다', async () => {
  const send = vi.fn().mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValue(Response.json({ transfer: { id: 't' }, repeated: true }, { status: 201 }));
  const alertMock = vi.fn();
  vi.stubGlobal('fetch', send);
  vi.stubGlobal('alert', alertMock);
  const { container } = render(<TransferForm />);
  const form = container.querySelector('form')!;
  fireEvent.submit(form);
  await waitFor(() => expect(alertMock).toHaveBeenCalled());
  fireEvent.change(screen.getByLabelText(/제목/), { target: { value: '고친 제목' } });
  fireEvent.submit(form);
  await waitFor(() => expect(push).toHaveBeenLastCalledWith('/transfers/t'));
  expect(toast).toHaveBeenLastCalledWith(EDITS_LOST_MESSAGE, 'info');
  vi.unstubAllGlobals();
});

it('날짜를 숫자로 이어 적어도 연도가 네 자리를 넘지 않는다', () => {
  render(<TransferForm />);
  expect(screen.getByLabelText(/날짜/)).toHaveAttribute('max', '9999-12-31');
});

it('취소하면 양도 목록으로 간다', () => {
  render(<TransferForm />);
  push.mockClear();
  fireEvent.click(screen.getByRole('button', { name: '취소' }));
  expect(push).toHaveBeenCalledWith('/transfers');
});

it('등록하는 동안에는 고치거나 취소할 수 없고, 실패하면 다시 고칠 수 있다', async () => {
  let fail = (_: Error) => {};
  vi.stubGlobal('fetch', vi.fn(() => new Promise((_, reject) => { fail = reject; })));
  vi.stubGlobal('alert', vi.fn());
  const { container } = render(<TransferForm />);
  const title = screen.getByLabelText(/제목/);
  fireEvent.submit(container.querySelector('form')!);
  expect(title).toBeDisabled();
  expect(screen.getByRole('button', { name: '취소' })).toBeDisabled();
  await waitFor(() => { fail(new TypeError('Failed to fetch')); expect(title).toBeEnabled(); });
  vi.unstubAllGlobals();
});

it.each([/원가/, /양도가/])('%s 칸에서 마우스 휠을 굴려도 가격이 바뀌지 않게 칸을 벗어난다', (label) => {
  render(<TransferForm />);
  const field = screen.getByLabelText(label);
  field.focus();
  fireEvent.wheel(field);
  expect(document.activeElement).not.toBe(field);
});
