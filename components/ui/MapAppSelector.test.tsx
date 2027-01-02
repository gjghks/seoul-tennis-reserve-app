import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

vi.mock('@/lib/cn', () => ({ useThemeClass: () => (_: string, minimal: string) => minimal, cn: (...c: unknown[]) => c.filter(Boolean).join(' ') }));

import MapAppSelector from './MapAppSelector';

beforeEach(() => {
  // jsdom에는 showModal이 없다.
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  render(<MapAppSelector isOpen onClose={vi.fn()} destination={{ name: '코트', lat: 37.5, lng: 127 }} />);
});

it('열리면 이름 없는 배경이 아니라 닫기 버튼에 초점을 둔다', () => {
  expect(document.activeElement).toBe(screen.getByRole('button', { name: '닫기' }));
});

it('Tab은 보이는 버튼 사이에서만 돈다', () => {
  const close = screen.getByRole('button', { name: '닫기' });
  const last = screen.getByRole('button', { name: '카카오맵' });
  close.focus();
  fireEvent.keyDown(close, { key: 'Tab', shiftKey: true });
  expect(document.activeElement).toBe(last);
  fireEvent.keyDown(last, { key: 'Tab' });
  expect(document.activeElement).toBe(close);
});
