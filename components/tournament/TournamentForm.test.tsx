import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const { push, showToast } = vi.hoisted(() => ({ push: vi.fn(), showToast: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
vi.mock('@/contexts/ToastContext', () => ({ useToast: () => ({ showToast }) }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('@/lib/cn', () => ({ useThemeClass: () => (neo: string) => neo, cn: (...c: unknown[]) => c.filter(Boolean).join(' ') }));

import { EDITS_LOST_MESSAGE } from '@/lib/hooks/useCreateRequest';
import TournamentForm from './TournamentForm';

const fetchMock = vi.fn();
beforeEach(() => vi.stubGlobal('fetch', fetchMock.mockReset()));
afterEach(() => vi.unstubAllGlobals());

it('답을 받지 못해 다시 저장하면 같은 번호로 보내고, 새로 연 양식은 다른 번호를 쓴다', async () => {
  fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch')).mockImplementation(async () => Response.json({ id: 't1' }, { status: 201 }));
  const save = async (times: number) => {
    fireEvent.change(screen.getByLabelText(/대회명/), { target: { value: '봄 대회' } });
    fireEvent.submit(document.querySelector('form')!);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(times));
  };
  const { unmount } = render(<TournamentForm />);
  await save(1);
  await waitFor(() => expect(showToast).toHaveBeenCalledWith('네트워크 연결을 확인한 뒤 다시 시도해주세요.', 'error'));
  await save(2);
  await waitFor(() => expect(push).toHaveBeenCalledWith('/tournaments/t1'));
  unmount();
  render(<TournamentForm />);
  await save(3);
  const ids = fetchMock.mock.calls.map(([, init]) => JSON.parse(init.body).request_id);
  expect(ids[0]).toMatch(/^[0-9a-f-]{36}$/);
  expect(ids[1]).toBe(ids[0]);
  expect(ids[2]).not.toBe(ids[0]);
});

it('앞서 만든 대회가 이미 저장된 뒤에 고친 내용은 반영되지 않았다고 알리고 그 대회를 연다', async () => {
  fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValueOnce(Response.json({ id: 't2', repeated: true }, { status: 201 }));
  showToast.mockClear();
  render(<TournamentForm />);
  const save = (title: string) => {
    fireEvent.change(screen.getByLabelText(/대회명/), { target: { value: title } });
    fireEvent.submit(document.querySelector('form')!);
  };
  save('봄 대회');
  await waitFor(() => expect(showToast).toHaveBeenCalledTimes(1));
  save('가을 대회');
  await waitFor(() => expect(showToast).toHaveBeenLastCalledWith(EDITS_LOST_MESSAGE, 'info'));
  expect(push).toHaveBeenLastCalledWith('/tournaments/t2');
});

it('저장하는 동안에는 고치거나 취소할 수 없고, 실패하면 다시 고칠 수 있다', async () => {
  let fail = (_: Error) => {};
  fetchMock.mockImplementation(() => new Promise((_, reject) => { fail = reject; }));
  render(<TournamentForm />);
  const title = screen.getByLabelText(/대회명/);
  const cancel = screen.getByRole('button', { name: '취소' });
  fireEvent.change(title, { target: { value: '봄 대회' } });
  fireEvent.submit(document.querySelector('form')!);
  await waitFor(() => expect(fetchMock).toHaveBeenCalled());
  expect(title).toBeDisabled();
  expect(cancel).toBeDisabled();
  fail(new TypeError('Failed to fetch'));
  await waitFor(() => expect(title).toBeEnabled());
  fireEvent.click(cancel);
  expect(push).toHaveBeenLastCalledWith('/tournaments');
});

it('날짜를 숫자로 이어 적어도 연도가 네 자리를 넘지 않는다', () => {
  render(<TournamentForm />);
  expect(screen.getByLabelText(/경기 날짜/)).toHaveAttribute('max', '9999-12-31');
});
