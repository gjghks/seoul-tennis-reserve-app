import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

vi.mock('@/lib/cn', () => ({ useThemeClass: () => (_: string, minimal: string) => minimal, cn: (...c: unknown[]) => c.filter(Boolean).join(' ') }));
vi.mock('@/contexts/ToastContext', () => ({ useToast: () => ({ showToast: vi.fn() }) }));

import FeedbackModal from './FeedbackModal';

const onClose = vi.fn();
beforeEach(() => {
  onClose.mockClear();
  render(<FeedbackModal isOpen onClose={onClose} />);
});
const close = () => screen.getByRole('button', { name: '닫기' });

it('창 안에서 Esc를 누르면 닫는다', () => {
  fireEvent.keyDown(screen.getByRole('textbox', { name: '내용' }), { key: 'Escape' });
  expect(onClose).toHaveBeenCalledTimes(1);
});

it('Tab은 창 안에서만 돈다', () => {
  const textbox = screen.getByRole('textbox'); // 제출 버튼이 꺼져 있어 마지막 칸이다
  textbox.focus();
  fireEvent.keyDown(textbox, { key: 'Tab' });
  expect(document.activeElement).toBe(close());
  fireEvent.keyDown(close(), { key: 'Tab', shiftKey: true });
  expect(document.activeElement).toBe(textbox);
});

it('창 안의 글자를 눌러도 초점이 창에 남는다', () => {
  const panel = screen.getByRole('document');
  panel.focus();
  expect(document.activeElement).toBe(panel);
  fireEvent.keyDown(panel, { key: 'Tab', shiftKey: true });
  expect(document.activeElement).toBe(screen.getByRole('textbox'));
});
