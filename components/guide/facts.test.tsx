import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

vi.mock('@/lib/cn', () => ({ useThemeClass: () => (_: string, minimal: string) => minimal, cn: (...c: unknown[]) => c.filter(Boolean).join(' ') }));
vi.mock('@/contexts/ThemeContext', () => ({ useTheme: () => ({ isNeoBrutalism: false }) }));
vi.mock('@/lib/hooks/useInView', () => ({ useInView: () => ({ ref: () => {}, inView: true }) }));

import LadderGuideContent from './LadderGuideContent';
import RecordsGuideContent from './RecordsGuideContent';

const text = () => document.body.textContent?.replace(/\s+/g, ' ') ?? '';

// 계산 규칙: supabase/migrations/20261230000008_ladder_from_records.sql
it('래더 체험은 실제 규칙으로 계산하고 800점 아래로 내려가지 않는다', () => {
  render(<LadderGuideContent />);
  const press = (name: RegExp) => fireEvent.click(screen.getByRole('button', { name }));
  expect(text()).toContain('1200 점');
  expect(screen.getByText('중급 티어').className).not.toContain('text-white');
  press(/승리.*\+20/);
  expect(text()).toContain('1220 점');
  press(/초기화/);
  press(/패배.*-20/);
  expect(text()).toContain('1180 점');
  const lose = screen.getByRole('button', { name: /패배/ });
  for (let i = 0; i < 100; i++) fireEvent.click(lose);
  expect(text()).toContain('800 점');
  expect(text()).toContain('1200점인 상대와 단식');
});

it('기록 가이드는 없는 코트별 승률을 보여주지 않는다', () => {
  render(<RecordsGuideContent />);
  fireEvent.click(screen.getByText('코트별 기록'));
  expect(text()).toContain('가장 많이 방문한 코트');
  expect(text()).toContain('8회 방문');
  expect(text()).not.toMatch(/승률 (75|60|50)%/);
});
