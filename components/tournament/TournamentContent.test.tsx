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

it('더 보기에 실패하면 처음 목록으로 돌아갈 수 있다', async () => {
  fetchMock.mockImplementation(ok);
  show();
  await screen.findByText('봄 대회');
  fetchMock.mockImplementation(fail);
  click('더 보기');
  await screen.findByRole('alert');
  click('첫 페이지로');
  await screen.findByText('봄 대회');
});
