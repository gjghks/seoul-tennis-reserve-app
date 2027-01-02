import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { expect, it, vi } from 'vitest';
import type { MatchScore } from '@/lib/constants/tennis';

vi.mock('@/lib/cn', () => ({ useThemeClass: () => (neo: string) => neo, cn: (...c: unknown[]) => c.filter(Boolean).join(' ') }));

import ScoreInput from './ScoreInput';

const saved = vi.fn();
const Form = () => {
  const [score, setScore] = useState<MatchScore>({ sets: [{ my: 0, opp: 0, tb: { my: 0, opp: 0 } }] });
  return <ScoreInput score={score} onChange={(next) => { saved(next); setScore(next); }} />;
};

it.each(['나', '상대', 'TB', '상대 타이브레이크'])('%s 칸을 누르면 0을 골라 두어 새 숫자가 대신한다', (label) => {
  render(<Form />);
  const field = screen.getByLabelText<HTMLInputElement>(label);
  const select = vi.spyOn(field, 'select');
  fireEvent.focus(field);
  expect(select).toHaveBeenCalled();
});

it.each(['나', 'TB'])('%s 칸에 06처럼 앞에 0이 남지 않고, 두 자리 수도 적을 수 있다', (label) => {
  render(<Form />);
  const field = screen.getByLabelText<HTMLInputElement>(label);
  fireEvent.change(field, { target: { value: '06' } });
  expect(field.value).toBe('6');
  fireEvent.change(field, { target: { value: '1' } });
  fireEvent.change(field, { target: { value: '10' } });
  expect(field.value).toBe('10');
  const [set] = saved.mock.lastCall![0].sets;
  expect(label === '나' ? set.my : set.tb.my).toBe(10);
});

it('점수 칸에서 Enter를 누르면 저장하지 않고 다음 칸으로 간다', () => {
  render(<Form />);
  const labels = ['나', '상대', 'TB', '상대 타이브레이크'];
  labels.forEach((label, i) => {
    const field = screen.getByLabelText(label);
    field.focus();
    expect(fireEvent.keyDown(field, { key: 'Enter' })).toBe(false);
    expect(document.activeElement).toBe(screen.getByLabelText(labels[i + 1] ?? label));
  });
  expect(fireEvent.keyDown(screen.getByRole('button', { name: '세트 추가' }), { key: 'Enter' })).toBe(true);
});

it.each(['나', '상대', 'TB', '상대 타이브레이크'])('%s 칸에서 마우스 휠을 굴려도 점수가 바뀌지 않게 칸을 벗어난다', (label) => {
  render(<Form />);
  const field = screen.getByLabelText(label);
  field.focus();
  fireEvent.wheel(field);
  expect(document.activeElement).not.toBe(field);
});
