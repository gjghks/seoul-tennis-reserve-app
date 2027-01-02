import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { SWRConfig } from 'swr';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const showToast = vi.hoisted(() => vi.fn());
const auth = vi.hoisted(() => ({ user: { id: 'me' } as { id: string } | null }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: auth.user, loading: false }) }));
vi.mock('@/lib/signOutCleanup', () => ({ reloadPage: vi.fn() }));
vi.mock('@/contexts/ToastContext', () => ({ useToast: () => ({ showToast }) }));
vi.mock('@/lib/cn', () => ({ useThemeClass: () => (_: string, min: string) => min, cn: (...c: unknown[]) => c.filter(Boolean).join(' ') }));
vi.mock('@/components/profile/ProfileAvatar', () => ({ default: () => null }));

import ClearMemberData from '@/contexts/ClearMemberData';
import UnifiedProfileSection from './UnifiedProfileSection';

const ME = '/api/profile/me';
const TENNIS = '/api/profile/tennis';
const stored: Record<string, object> = {
  [ME]: { nickname: '회원', bio: '옛 소개', gender: null },
  [TENNIS]: { career_years: 3, ntrp_rating: 3, skill_level: 'intermediate', preferred_hand: null, age_group: null },
};
const status: Record<string, number> = {};
const puts: string[] = [];
let gets = 0;

beforeEach(() => {
  for (const key of Object.keys(status)) delete status[key];
  puts.length = 0;
  auth.user = { id: 'me' };
  showToast.mockReset();
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    if (method === 'PUT') puts.push(url);
    else gets++;
    if (!auth.user) return Response.json({ error: 'x' }, { status: 401 });
    const code = status[`${method} ${url}`] ?? 200;
    if (code !== 200) return Response.json({ error: '이미 사용 중인 닉네임입니다.' }, { status: code });
    return Response.json({ profile: { ...stored[url], ...(method === 'PUT' ? JSON.parse(init?.body as string) : {}) } });
  });
});
afterEach(() => vi.unstubAllGlobals());

const show = () => render(
  <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0, shouldRetryOnError: false }}><UnifiedProfileSection /></SWRConfig>
);
const edit = async () => {
  fireEvent.click(await screen.findByRole('button', { name: '수정' }));
  fireEvent.change(screen.getByLabelText('닉네임'), { target: { value: '새이름' } });
  fireEvent.change(screen.getByLabelText('한줄 소개'), { target: { value: '새 소개' } });
  fireEvent.click(screen.getByRole('button', { name: '저장' }));
};

it.each([ME, TENNIS])('%s를 받지 못하면 고치지 못하게 하고 다시 시도하게 한다', async (url) => {
  status[`GET ${url}`] = 500;
  show();
  expect((await screen.findByRole('alert')).textContent).toContain('프로필을 불러오지 못했습니다');
  expect(screen.queryByRole('button', { name: /수정|프로필 설정하기/ })).toBeNull();

  delete status[`GET ${url}`];
  fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
  await screen.findByRole('button', { name: '수정' });
  expect(screen.getByText('NTRP 3')).toBeTruthy();
});

it.each([
  ['닉네임이 이미 쓰이면 테니스 정보도 저장하지 않고', ME, 409, [ME]],
  ['테니스 정보 저장에 실패하면', TENNIS, 500, [ME, TENNIS]],
])('%s 입력하던 내용을 남긴다', async (_, url, code, sent) => {
  status[`PUT ${url}`] = code;
  show();
  await edit();
  await waitFor(() => expect(showToast).toHaveBeenCalledWith(expect.any(String), 'error'));
  expect(puts).toEqual(sent);
  expect(screen.getByLabelText<HTMLInputElement>('닉네임').value).toBe('새이름');
  expect(screen.getByLabelText<HTMLTextAreaElement>('한줄 소개').value).toBe('새 소개');
});

it('저장하면 새 내용을 보여주고, 다시 고칠 때도 새 내용에서 시작한다', async () => {
  show();
  await edit();
  await screen.findByText('새 소개');
  expect(puts).toEqual([ME, TENNIS]);
  fireEvent.click(screen.getByRole('button', { name: '수정' }));
  expect(screen.getByLabelText<HTMLInputElement>('닉네임').value).toBe('새이름');
});

it('소개에 적은 긴 주소는 상자 안에서 줄을 바꾼다', async () => {
  show();
  expect((await screen.findByText('옛 소개')).className).toContain('[overflow-wrap:anywhere]');
});

it('고치는 중에 로그인이 풀렸다가 다시 로그인해도 쓰던 내용이 남는다', async () => {
  const provider = () => new Map();
  const onEditingChange = vi.fn();
  const tree = () => (
    <SWRConfig value={{ provider, dedupingInterval: 0, shouldRetryOnError: false }}><ClearMemberData /><UnifiedProfileSection onEditingChange={onEditingChange} /></SWRConfig>
  );
  const { rerender } = render(tree());
  fireEvent.click(await screen.findByRole('button', { name: '수정' }));
  expect(onEditingChange).toHaveBeenLastCalledWith(true);
  fireEvent.change(screen.getByLabelText('한줄 소개'), { target: { value: '새 소개' } });
  for (const user of [null, { id: 'me' }]) {
    const before = gets;
    auth.user = user;
    rerender(tree());
    await waitFor(() => expect(gets).toBeGreaterThan(before));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(screen.getByLabelText<HTMLTextAreaElement>('한줄 소개').value).toBe('새 소개');
    expect(screen.queryAllByText(/로그인이 풀렸습니다/)).toHaveLength(user ? 0 : 1);
  }
  fireEvent.click(screen.getByRole('button', { name: '취소' }));
  expect(onEditingChange).toHaveBeenLastCalledWith(false);
});

it('저장하는 동안에는 내용을 바꿀 수 없다', async () => {
  show();
  await edit();
  expect(screen.getByLabelText('한줄 소개')).toBeDisabled();
  await screen.findByText('새 소개');
});
