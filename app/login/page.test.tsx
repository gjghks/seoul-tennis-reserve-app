import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ query: '', signIn: vi.fn(async () => ({ error: null })), replace: vi.fn() }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: state.replace, push: vi.fn(), back: vi.fn() }),
  useSearchParams: () => new URLSearchParams(state.query),
}));
vi.mock('@/lib/supabase', () => ({ supabase: { auth: { signInWithOAuth: state.signIn } } }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: null, loading: false }) }));
vi.mock('@/contexts/ThemeContext', () => ({ useTheme: () => ({ isNeoBrutalism: false }) }));
vi.mock('@/lib/cn', () => ({ useThemeClass: () => (_: string, minimal: string) => minimal, cn: (...c: unknown[]) => c.filter(Boolean).join(' ') }));

import LoginPage from './page';

const start = async (query: string, button = /카카오로 계속하기/) => {
  state.query = query;
  const view = render(<LoginPage />);
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: button })); });
  expect(state.signIn).toHaveBeenCalled();
  view.unmount();
  return localStorage.getItem('auth_redirect');
};

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
});

it('가려던 화면을 기억한다', async () => {
  expect(await start('redirect=%2Fmatching%2Fnew')).toBe('/matching/new');
});

it('그만둔 로그인의 화면을 다음 로그인에 쓰지 않는다', async () => {
  await start('redirect=%2Fmatching%2Fnew');
  expect(await start('')).toBeNull();
});

it.each(['error=access_denied', 'error=auth_error'])('실패한 뒤(%s) 다시 시도하면 원래 가려던 화면을 유지한다', async (query) => {
  await start('redirect=%2Fmatching%2Fnew');
  expect(await start(query, /Google/i)).toBe('/matching/new');
});

it('새로 받은 화면이 이전 화면보다 먼저다', async () => {
  await start('redirect=%2Fmatching%2Fnew');
  expect(await start('redirect=%2Fmy')).toBe('/my');
  expect(await start('redirect=%2F%2Fevil.example')).toBeNull();
});

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148';
const openIn = (userAgent: string, query = '') => {
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(userAgent);
  state.query = query;
  render(<LoginPage />);
};
const COPY = { name: '로그인 주소 복사' };
const OPEN = { name: '기본 브라우저에서 열기' };

describe('앱 안의 브라우저', () => {
  const writeText = vi.fn();
  beforeEach(() => vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { clipboard: { writeText } })));
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it.each([
    ['redirect=%2Fmatching%2Fnew&error=auth_error&error_description=x', '/login?redirect=%2Fmatching%2Fnew'],
    ['redirect=%2Ftournaments%2Fshare%2Ftoken1', '/login'],
    ['', '/login'],
  ])('아이폰에서는 돌아갈 화면만 담은 로그인 주소를 복사하게 한다: %s', async (query, path) => {
    writeText.mockReset().mockResolvedValue(undefined);
    openIn(`${IPHONE} Instagram 300.0`, query);
    const address = `${location.origin}${path}`;
    expect(screen.getByText(address)).toBeTruthy();
    expect(screen.getByText(/Safari 주소창에 붙여 넣어/)).toBeTruthy();
    expect(screen.queryByRole('button', OPEN)).toBeNull();
    fireEvent.click(screen.getByRole('button', COPY));
    expect(writeText).toHaveBeenCalledWith(address);
    expect((await screen.findByText('주소를 복사했습니다')).getAttribute('role')).toBe('status');
  });

  it('복사하지 못하면 직접 복사하도록 알려 준다', async () => {
    writeText.mockReset().mockRejectedValue(new Error('denied'));
    openIn(`${IPHONE} Instagram 300.0`);
    fireEvent.click(screen.getByRole('button', COPY));
    expect(await screen.findByText(/길게 눌러 복사/)).toBeTruthy();
  });

  it('아이폰 카카오톡에서는 여는 버튼이 있어도 복사 안내가 남는다', () => {
    openIn(`${IPHONE} KAKAOTALK 10.0`);
    expect(screen.getByRole('button', OPEN)).toBeTruthy();
    expect(screen.getByRole('button', COPY)).toBeTruthy();
  });

  it('안드로이드에서는 지금처럼 여는 버튼만 보인다', () => {
    openIn('Mozilla/5.0 (Linux; Android 14; wv) Chrome/130.0 Mobile KAKAOTALK 10.0');
    expect(screen.getByRole('button', OPEN)).toBeTruthy();
    expect(screen.queryByRole('button', COPY)).toBeNull();
  });
});

// 뒤로 가기로 저장된 화면이 그대로 살아나면 React 상태도 남는다.
it('로그인 화면으로 되돌아오면 버튼을 다시 누를 수 있다', async () => {
  state.query = '';
  render(<LoginPage />);
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: /카카오로 계속하기/ })); });
  expect(screen.getByRole('button', { name: /로그인 중/ })).toBeDisabled();
  const back = (persisted: boolean) => act(() => { window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted })); });
  back(false);
  expect(screen.getByRole('button', { name: /로그인 중/ })).toBeDisabled();
  back(true);
  expect(screen.getByRole('button', { name: /카카오로 계속하기/ })).toBeEnabled();
  expect(screen.getByRole('button', { name: /Google로 계속하기/ })).toBeEnabled();
});
