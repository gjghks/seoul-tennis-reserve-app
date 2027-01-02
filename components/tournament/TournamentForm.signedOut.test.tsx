import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import TournamentForm from './TournamentForm';

const m = vi.hoisted(() => ({ push: vi.fn(), showToast: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: m.push, back: vi.fn() }) }));
vi.mock('@/lib/cn', () => ({ useThemeClass: () => (_: string, minimal: string) => minimal, cn: (...c: unknown[]) => c.filter(Boolean).join(' ') }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: null }) }));
vi.mock('@/contexts/ToastContext', () => ({ useToast: () => ({ showToast: m.showToast }) }));

it('로그인이 풀린 채 저장을 눌러도 화면을 떠나지 않아 쓰던 글이 남는다', () => {
  const { container } = render(<TournamentForm />);
  const title = container.querySelector<HTMLInputElement>('#title')!;
  fireEvent.change(title, { target: { value: '쓰던 대회' } });
  fireEvent.change(container.querySelector('#play_date')!, { target: { value: '2099-01-10' } });
  fireEvent.click(screen.getByRole('button', { name: '대회 만들기' }));
  expect(m.showToast).toHaveBeenCalledWith(expect.stringContaining('새 탭에서 로그인'), 'error');
  expect(m.push).not.toHaveBeenCalled();
  expect(title.value).toBe('쓰던 대회');
});
