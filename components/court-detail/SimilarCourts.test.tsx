import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import type { SimilarCourt } from '@/lib/utils/similarCourts';
import SimilarCourts from './SimilarCourts';

const courts = ['A', 'B', 'C'].map((id) => ({
  SVCID: id, SVCNM: id, AREANM: '중구', PLACENM: id, SVCSTATNM: '접수중', PAYATNM: '유료', V_MIN: '', V_MAX: '',
})) as SimilarCourt[];

it('moves the position dot while swiping, also when the list arrives after the first render', () => {
  const view = render(<SimilarCourts district="중구" courts={[]} isNeoBrutalism />);
  expect(view.container.innerHTML).toBe('');
  view.rerender(<SimilarCourts district="중구" courts={courts} isNeoBrutalism />);
  const dots = () => screen.getAllByRole('button').map((dot) => dot.className.includes('w-5'));
  expect(dots()).toEqual([true, false, false]);
  const row = view.container.querySelector('.snap-x') as HTMLElement;
  Object.defineProperty(row.children[0], 'offsetWidth', { value: 240 });
  row.scrollLeft = 504; // (240 + 12) * 2
  fireEvent.scroll(row);
  expect(dots()).toEqual([false, false, true]);
});
