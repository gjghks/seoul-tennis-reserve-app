import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

vi.mock('@/lib/cn', () => ({ useThemeClass: () => (_: string, minimal: string) => minimal, cn: (...c: unknown[]) => c.filter(Boolean).join(' ') }));
vi.mock('@/contexts/ThemeContext', () => ({ useTheme: () => ({ isNeoBrutalism: false }) }));

import MatchingGuideContent from './MatchingGuideContent';
import TransfersGuideContent from './TransfersGuideContent';

// 예시 글은 실제로 없으므로 키보드나 화면 낭독기로도 열 수 없어야 한다.
it.each([
  ['매칭', MatchingGuideContent, '/matching/demo-1'],
  ['양도', TransfersGuideContent, '/transfers/trans-1'],
  ['나눔', TransfersGuideContent, '/transfers/trans-2'],
])('%s 가이드의 예시 카드는 열 수 없는 글로 연결되지 않는다', (_, Guide, href) => {
  const { container } = render(<Guide />);
  for (const button of screen.getAllByRole('button')) {
    if (container.querySelector(`a[href="${href}"]`)) break;
    fireEvent.click(button);
  }
  const link = container.querySelector(`a[href="${href}"]`);
  expect(link).not.toBeNull();
  expect(link!.closest('[inert]')).not.toBeNull();
});
