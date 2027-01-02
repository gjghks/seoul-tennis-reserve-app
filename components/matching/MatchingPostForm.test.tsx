import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { EDITS_LOST_MESSAGE } from '@/lib/hooks/useCreateRequest';
import MatchingPostForm from './MatchingPostForm';

const { showToast, push } = vi.hoisted(() => ({ showToast: vi.fn(), push: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
vi.mock('@/contexts/ToastContext', () => ({ useToast: () => ({ showToast }) }));
vi.mock('@/lib/hooks/useRefreshLists', () => ({ useRefreshLists: () => vi.fn() }));
vi.mock('@/lib/cn', () => ({
  useThemeClass: () => (_neo: string, minimal: string) => minimal,
  cn: (...v: unknown[]) => v.filter(Boolean).join(' '),
}));

it('moves the end time along with the start time', () => {
  render(<MatchingPostForm />);
  fireEvent.change(screen.getByLabelText(/시작 시간/), { target: { value: '19:00' } });
  expect(screen.getByLabelText('종료 시간')).toHaveValue('21:00');
});

it('keeps an end time the member chose while the start is being corrected', () => {
  render(<MatchingPostForm />);
  const start = screen.getByLabelText(/시작 시간/);
  const end = screen.getByLabelText('종료 시간');
  fireEvent.change(end, { target: { value: '19:00' } });
  for (const value of ['17:00', '18:00']) {
    fireEvent.change(start, { target: { value } });
    expect(end).toHaveValue('19:00');
  }
  fireEvent.change(start, { target: { value: '20:00' } });
  expect(end).toHaveValue('22:00');
});

it('accepts no more description than the server does', () => {
  render(<MatchingPostForm />);
  expect(screen.getByLabelText('상세 설명')).toHaveAttribute('maxlength', '500');
});

it('accepts a cost that is not a multiple of 1,000 won', () => {
  render(<MatchingPostForm />);
  const cost = screen.getByPlaceholderText('예: 10000');
  fireEvent.change(cost, { target: { value: '7500' } });
  expect(cost).toBeValid();
});

it('답을 받지 못하면 한국어로 알리고, 다시 보낼 때 같은 번호를 쓴다', async () => {
  const send = vi.fn().mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValue(Response.json({ post: { id: 'p' } }, { status: 201 }));
  vi.stubGlobal('fetch', send);
  const { container } = render(<MatchingPostForm />);
  fireEvent.change(screen.getByLabelText(/제목/), { target: { value: '같이 쳐요' } });
  fireEvent.change(container.querySelector('#courtName')!, { target: { value: '코트' } });
  fireEvent.change(container.querySelector('#contactType')!, { target: { value: 'kakao' } });
  fireEvent.change(screen.getByPlaceholderText('카카오톡 ID'), { target: { value: 'my-id' } });
  const form = container.querySelector('form')!;
  fireEvent.submit(form);
  await waitFor(() => expect(showToast).toHaveBeenCalledWith('네트워크 연결을 확인한 뒤 다시 시도해주세요.', 'error'));
  fireEvent.submit(form);
  await waitFor(() => expect(send).toHaveBeenCalledTimes(2));
  const ids = send.mock.calls.map(([, init]) => JSON.parse(init.body).request_id);
  expect(ids[0]).toMatch(/^[0-9a-f-]{36}$/);
  expect(ids[1]).toBe(ids[0]);
  vi.unstubAllGlobals();
});

it('앞서 보낸 글이 이미 저장된 뒤에 고친 내용은 반영되지 않았다고 알리고 그 글을 연다', async () => {
  const send = vi.fn().mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValue(Response.json({ post: { id: 'p' }, repeated: true }, { status: 201 }));
  vi.stubGlobal('fetch', send);
  showToast.mockClear();
  const { container } = render(<MatchingPostForm />);
  fireEvent.change(screen.getByLabelText(/제목/), { target: { value: '같이 쳐요' } });
  fireEvent.change(container.querySelector('#courtName')!, { target: { value: '코트' } });
  fireEvent.change(container.querySelector('#contactType')!, { target: { value: 'kakao' } });
  fireEvent.change(screen.getByPlaceholderText('카카오톡 ID'), { target: { value: 'my-id' } });
  const form = container.querySelector('form')!;
  fireEvent.submit(form);
  await waitFor(() => expect(showToast).toHaveBeenCalledTimes(1));
  fireEvent.change(screen.getByPlaceholderText('카카오톡 ID'), { target: { value: 'new-id' } });
  fireEvent.submit(form);
  await waitFor(() => expect(showToast).toHaveBeenLastCalledWith(EDITS_LOST_MESSAGE, 'info'));
  expect(push).toHaveBeenLastCalledWith('/matching/p');
  vi.unstubAllGlobals();
});

it('날짜를 숫자로 이어 적어도 연도가 네 자리를 넘지 않는다', () => {
  render(<MatchingPostForm />);
  expect(screen.getByLabelText(/날짜/)).toHaveAttribute('max', '9999-12-31');
});

it('취소하면 매칭 목록으로 간다', () => {
  render(<MatchingPostForm />);
  fireEvent.click(screen.getByRole('button', { name: '취소' }));
  expect(push).toHaveBeenLastCalledWith('/matching');
});

it('등록하는 동안에는 고치거나 취소할 수 없고, 실패하면 다시 고칠 수 있다', async () => {
  let fail = (_: Error) => {};
  vi.stubGlobal('fetch', vi.fn(() => new Promise((_, reject) => { fail = reject; })));
  const { container } = render(<MatchingPostForm />);
  const title = screen.getByLabelText(/제목/);
  fireEvent.change(title, { target: { value: '같이 쳐요' } });
  fireEvent.change(container.querySelector('#courtName')!, { target: { value: '코트' } });
  fireEvent.change(container.querySelector('#contactType')!, { target: { value: 'kakao' } });
  fireEvent.change(screen.getByPlaceholderText('카카오톡 ID'), { target: { value: 'my-id' } });
  fireEvent.submit(container.querySelector('form')!);
  expect(title).toBeDisabled();
  expect(screen.getByRole('button', { name: '취소' })).toBeDisabled();
  await waitFor(() => { fail(new TypeError('Failed to fetch')); expect(title).toBeEnabled(); });
  vi.unstubAllGlobals();
});
