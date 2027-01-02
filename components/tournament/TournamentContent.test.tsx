import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { SWRConfig } from 'swr';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/lib/cn', () => ({ useThemeClass: () => (_: string, min: string) => min, cn: (...c: unknown[]) => c.filter(Boolean).join(' ') }));
vi.mock('@/components/tournament/TournamentCard', () => ({ default: ({ tournament }: { tournament: { id: string } }) => <div>{tournament.id}</div> }));
vi.mock('@/components/tournament/TournamentLifecycleDemo', () => ({ default: () => null }));

import TournamentContent from './TournamentContent';

const ok = async () => Response.json({ data: [{ id: '봄 대회' }], total: 20 });
const fail = async () => Response.json({ error: 'x' }, { status: 500 });
const fetchMock = vi.fn();
beforeEach(() => vi.stubGlobal('fetch', fetchMock.mockReset()));
afterEach(() => vi.unstubAllGlobals());
const show = () =>
  render(<SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0, shouldRetryOnError: false }}><TournamentContent /></SWRConfig>);
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

it('새로고침에 실패해도 보이던 대회를 남기고 알린다', async () => {
  fetchMock.mockImplementation(ok);
  show();
  await screen.findByText('봄 대회');
  fetchMock.mockImplementation(fail);
  click('새로고침');
  expect((await screen.findByRole('alert')).textContent).toContain('새로고침하지 못했습니다');
  expect(screen.getByText('봄 대회')).toBeTruthy();

  fetchMock.mockImplementation(ok);
  click('다시 시도');
  await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
});

it('처음부터 받지 못하면 없다고 하지 않고 다시 시도하게 한다', async () => {
  fetchMock.mockImplementation(fail);
  show();
  expect((await screen.findByRole('alert')).textContent).toContain('대회 목록을 불러오지 못했습니다');
  expect(screen.queryByText('만든 대회가 없습니다')).toBeNull();
  fetchMock.mockImplementation(ok);
  click('다시 시도');
  await screen.findByText('봄 대회');
});

it('더 보기를 불러오는 동안과 실패했을 때도 보이던 대회를 남긴다', async () => {
  fetchMock.mockImplementation(ok);
  show();
  await screen.findByText('봄 대회');
  let finish = (_: Response) => {};
  fetchMock.mockImplementation(() => new Promise<Response>((resolve) => { finish = resolve; }));
  click('더 보기');
  expect(screen.getByText('봄 대회')).toBeTruthy();
  const calls = fetchMock.mock.calls.length;
  click('불러오는 중...');
  expect(fetchMock.mock.calls.length).toBe(calls);
  finish(await fail());
  const alert = await screen.findByRole('alert');
  expect(alert.textContent).toBe('대회를 더 불러오지 못했습니다.');
  // 누른 버튼 옆, 목록 아래에 알린다.
  expect(screen.getByText('봄 대회').compareDocumentPosition(alert) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(screen.queryByRole('button', { name: '더 보기' })).toBeNull();
  fetchMock.mockImplementation(async () => Response.json({ data: [{ id: '봄 대회' }, { id: '가을 대회' }], total: 2 }));
  click('다시 시도');
  await screen.findByText('가을 대회');
  expect(String(fetchMock.mock.lastCall![0])).toContain('limit=24');
});

it('더 본 목록의 새로고침이 실패하면 새로고침 실패로 알린다', async () => {
  fetchMock.mockImplementation(async (url: string) => {
    const limit = Number(new URL(url, 'http://localhost').searchParams.get('limit'));
    return Response.json({ data: Array.from({ length: limit }, (_, i) => ({ id: `대회 ${i + 1}` })), total: 40 });
  });
  show();
  await screen.findByText('대회 12');
  click('더 보기');
  await screen.findByText('대회 24');
  fetchMock.mockImplementation(fail);
  click('새로고침');
  expect((await screen.findByRole('alert')).textContent).toContain('새로고침하지 못했습니다');
  expect(screen.getByRole('button', { name: '더 보기' })).toBeTruthy();
});

it('상태를 바꾸면 다른 상태의 대회를 남겨 두지 않는다', async () => {
  fetchMock.mockImplementation(ok);
  show();
  await screen.findByText('봄 대회');
  click('더 보기');
  await screen.findByRole('button', { name: '더 보기' });
  fetchMock.mockImplementation(() => new Promise(() => {}));
  fireEvent.change(screen.getByRole('combobox'), { target: { value: 'completed' } });
  expect(screen.queryByText('봄 대회')).toBeNull();
});
