import { useState } from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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

it('카테고리가 필수이고 무엇을 골랐는지 알려준다', () => {
  const group = screen.getByRole('group', { name: '카테고리 (필수)' });
  const bug = within(group).getByRole('button', { name: /버그 제보/ });
  expect(bug.getAttribute('aria-pressed')).toBe('false');
  fireEvent.click(bug);
  expect(within(group).getAllByRole('button', { pressed: true })).toEqual([bug]);
});

it('창 안에서 누른 채 밖에서 떼면 닫지 않고, 밖을 누르면 닫는다', () => {
  const backdrop = screen.getByRole('dialog');
  fireEvent.pointerDown(screen.getByRole('textbox'));
  fireEvent.click(backdrop);
  expect(onClose).not.toHaveBeenCalled();
  fireEvent.pointerDown(backdrop);
  fireEvent.click(backdrop);
  expect(onClose).toHaveBeenCalledTimes(1);
});

it('뒤로 가기는 창만 닫고, 쓰던 글은 다시 열 때 남아 있다', async () => {
  cleanup();
  window.history.replaceState({ page: 1 }, '', '/matching');
  function Page() {
    const [open, setOpen] = useState(false);
    return <><button type="button" onClick={() => setOpen(true)}>의견</button><FeedbackModal isOpen={open} onClose={() => setOpen(false)} /></>;
  }
  render(<Page />);
  const open = () => fireEvent.click(screen.getByRole('button', { name: '의견' }));
  const gone = () => waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  const length = () => window.history.length;

  open();
  fireEvent.change(screen.getByRole('textbox'), { target: { value: '쓰던 글' } });
  const opened = length();
  window.history.back();
  await gone();
  expect(window.location.pathname).toBe('/matching');
  expect(window.history.state).toEqual({ page: 1 });

  open();
  expect(length()).toBe(opened);
  expect((screen.getByRole('textbox') as HTMLTextAreaElement).value).toBe('쓰던 글');
  // 버튼으로 닫으면 뒤로 가기용 자리도 치운다.
  fireEvent.click(close());
  await gone();
  await waitFor(() => expect(window.history.state).toEqual({ page: 1 }));
});
