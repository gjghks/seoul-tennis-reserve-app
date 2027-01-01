import { act, render, screen } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('@/lib/cn', () => ({ useThemeClass: () => (neo: string) => neo }));
import OpenDates from './OpenDates';

const checkedAt = '2027-01-29T06:10:00+00:00'; // 15:10 KST
const text = () => document.body.textContent?.replace(/\s+/g, ' ') ?? '';

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date('2027-01-29T06:30:00Z')); });
afterEach(() => vi.useRealTimers());

it('달마다 나눠 요일과 함께 보여준다', () => {
  render(<OpenDates dates={['2027-01-30', '2027-01-31', '2027-02-02']} checkedAt={checkedAt} />);
  expect(screen.getByRole('list', { name: '1월' }).textContent).toBe('30(토)31(일)');
  expect(screen.getByRole('list', { name: '2월' }).textContent).toBe('2(화)');
  expect(text()).toContain('15:10 확인');
  expect(text()).toContain('거주지 제한');
});

it('가능한 날이 없으면 없다고 알린다', () => {
  render(<OpenDates dates={[]} checkedAt={checkedAt} />);
  expect(text()).toContain('내일부터 온라인으로 예약 가능한 날이 없어요');
  expect(text()).not.toContain('마감됐');
});

it('화면을 열어 둔 채 2시간이 지나면 숨긴다', () => {
  const { container } = render(<OpenDates dates={['2027-01-30']} checkedAt={checkedAt} />);
  act(() => { vi.advanceTimersByTime(95 * 60_000); });
  expect(container.innerHTML).not.toBe('');
  act(() => { vi.advanceTimersByTime(10 * 60_000); });
  expect(container.innerHTML).toBe('');
});

it('자정이 지나면 오늘이 된 날짜를 뺀다', () => {
  vi.setSystemTime(new Date('2027-01-29T14:58:00Z')); // 23:58 KST
  render(<OpenDates dates={['2027-01-30', '2027-01-31']} checkedAt="2027-01-29T14:30:00+00:00" />);
  expect(text()).toContain('30(토)');
  act(() => { vi.advanceTimersByTime(3 * 60_000); });
  expect(text()).not.toContain('30(토)');
  expect(text()).toContain('31(일)');
});

it('서버에서도 같은 내용을 그린다', () => {
  expect(renderToString(<OpenDates dates={['2027-01-30']} checkedAt={checkedAt} />)).toContain('30');
});
