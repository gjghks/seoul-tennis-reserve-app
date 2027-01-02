import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { SWRConfig, useSWRConfig } from 'swr';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ usePathname: () => '/', useRouter: () => ({ push: vi.fn() }), useSearchParams: () => new URLSearchParams(window.location.search) }));
vi.mock('@/lib/cn', () => ({ useThemeClass: () => (neo: string) => neo, cn: (...c: unknown[]) => c.filter(Boolean).join(' ') }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('@/components/profile/ProfileGate', () => ({ default: ({ children }: { children: React.ReactNode }) => children }));
vi.mock('@/components/ui/Skeleton', () => ({ default: () => null }));
vi.mock('./TransferCard', () => ({ default: ({ transfer }: { transfer: { id: string } }) => <div>{transfer.id}</div> }));

import TransfersContent from './TransfersContent';

const fetchMock = vi.fn();
const show = () => render(<SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0, shouldRetryOnError: false }}><TransfersContent /></SWRConfig>);
const page = (offset: number) => ({ ok: true, json: async () => ({ transfers: [{ id: `글${offset}` }], total: 45 }) });

const scroll = vi.fn();
beforeEach(() => {
  Element.prototype.scrollIntoView = scroll.mockReset();
  vi.stubGlobal('fetch', fetchMock.mockReset().mockImplementation(async (url: string) => page(Number(new URL(url, 'http://x').searchParams.get('offset')))));
});
afterEach(() => {
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

it('reaches posts beyond the first 20 and starts over when the filter changes', async () => {
  show();
  await screen.findByText('글0');
  expect(screen.getByText('1 / 3')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '다음' }));
  await screen.findByText('글20');
  fireEvent.click(screen.getByRole('button', { name: '양도 완료' }));
  await screen.findByText('글0');
  expect(screen.getByText('1 / 3')).toBeTruthy();
});

it('says that loading failed instead of "no posts", and can retry', async () => {
  fetchMock.mockResolvedValueOnce({ ok: false, status: 500, json: async () => ({ error: 'x' }) });
  show();
  await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('불러오지 못했습니다'));
  expect(screen.queryByText('등록된 양도글이 없습니다')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
  await screen.findByText('글0');
});

it('still pages forward after a post was changed and the cached lists were cleared', async () => {
  let clear = async () => {};
  const Clear = () => {
    const { mutate } = useSWRConfig();
    clear = async () => { await mutate((key) => typeof key === 'string' && key.startsWith('/api/transfers?'), undefined); };
    return null;
  };
  const cache = new Map();
  const App = ({ list }: { list: boolean }) => (
    <SWRConfig value={{ provider: () => cache, shouldRetryOnError: false }}><Clear />{list && <TransfersContent />}</SWRConfig>
  );
  const { rerender } = render(<App list />);
  await screen.findByText('글0');
  fireEvent.click(screen.getByRole('button', { name: '다음' }));
  await screen.findByText('글20');
  rerender(<App list={false} />); // 상세 화면에서 글을 바꾸면 목록 캐시를 비운다
  await act(clear);
  window.history.replaceState(null, '', '/'); // 메뉴로 다시 열면 첫 쪽부터 보인다
  rerender(<App list />);
  await screen.findByText('글0');
  fireEvent.click(screen.getByRole('button', { name: '다음' }));
  await screen.findByText('글20');
});

it('goes back to the first page when the current page no longer exists', async () => {
  show();
  await screen.findByText('글0');
  fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ transfers: [], total: 0 }) });
  fireEvent.click(screen.getByRole('button', { name: '다음' }));
  await waitFor(() => expect(screen.getByText('1 / 3')).toBeTruthy());
  expect(screen.getByText('글0')).toBeTruthy();
});

it('shows that a retry is running', async () => {
  fetchMock.mockResolvedValueOnce({ ok: false, status: 500, json: async () => ({}) }).mockReturnValueOnce(new Promise(() => {}));
  show();
  await screen.findByRole('alert');
  fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
  await screen.findByRole('button', { name: '다시 시도 중' });
});

it('예시 카드는 양도를 금지할 수 있는 실제 코트를 예로 들지 않는다', async () => {
  const { container } = show();
  await screen.findByText('글0');
  expect(screen.getByText('주말 오전 테니스장 코트')).toBeTruthy();
  expect(container.textContent).not.toContain('올림픽공원');
});

it('글을 보고 뒤로 오면 고른 지역·상태·쪽이 그대로 보인다', async () => {
  const { unmount } = show();
  await screen.findByText('글0');
  fireEvent.click(screen.getByRole('button', { name: '양천구' }));
  fireEvent.click(screen.getByRole('button', { name: '양도 완료' }));
  fireEvent.click(await screen.findByRole('button', { name: '다음' }));
  await screen.findByText('글20');
  unmount();
  show();
  await screen.findByText('글20');
  const query = new URL(fetchMock.mock.calls.at(-1)![0], 'http://x').searchParams;
  expect([query.get('district'), query.get('status'), query.get('offset')]).toEqual(['양천구', 'completed', '20']);
});

it('다음 쪽으로 가거나 이미 본 쪽으로 돌아가면 목록의 처음을 보여준다', async () => {
  show();
  await screen.findByText('글0');
  expect(scroll).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: '다음' }));
  await screen.findByText('글20');
  expect(scroll.mock.contexts.at(-1)).toContainElement(screen.getByText('글20'));
  scroll.mockClear();
  fireEvent.click(screen.getByRole('button', { name: '이전' }));
  await screen.findByText('글0');
  expect(scroll).toHaveBeenCalledWith({ block: 'start', behavior: 'instant' });
  expect(scroll.mock.contexts.at(-1)).toContainElement(screen.getByText('글0'));
});
