import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { SWRConfig } from 'swr';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('@/lib/cn', () => ({ useThemeClass: () => (neo: string) => neo, cn: (...c: unknown[]) => c.filter(Boolean).join(' ') }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('@/components/profile/ProfileGate', () => ({ default: ({ children }: { children: React.ReactNode }) => children }));
vi.mock('@/components/ui/Skeleton', () => ({ default: () => null }));
vi.mock('./TransferCard', () => ({ default: ({ transfer }: { transfer: { id: string } }) => <div>{transfer.id}</div> }));

import TransfersContent from './TransfersContent';

const fetchMock = vi.fn();
const show = () => render(<SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0, shouldRetryOnError: false }}><TransfersContent /></SWRConfig>);
const page = (offset: number) => ({ ok: true, json: async () => ({ transfers: [{ id: `글${offset}` }], total: 45 }) });

beforeEach(() => vi.stubGlobal('fetch', fetchMock.mockReset().mockImplementation(async (url: string) => page(Number(new URL(url, 'http://x').searchParams.get('offset'))))));
afterEach(() => vi.unstubAllGlobals());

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
