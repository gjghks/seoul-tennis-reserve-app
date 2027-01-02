import { render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

const swr = vi.hoisted(() => ({ data: undefined as unknown }));
vi.mock('swr', () => ({ default: () => ({ data: swr.data, isLoading: false }) }));
vi.mock('@/lib/cn', () => ({ useThemeClass: () => (_: string, minimal: string) => minimal }));

import CongestionBadge from './CongestionBadge';

const show = (matchedAreaDistance?: number) => {
  swr.data = {
    area: '아차산', areaCode: 'POI', matchedAreaDistance,
    congestion: { level: '약간 붐빔', message: '', populationMin: 1, populationMax: 2, populationTime: '', forecast: [] },
  };
  return render(<CongestionBadge lat={37.5} lng={127} isNeoBrutalism={false} variant="full" />).container;
};

it('멀리 있는 곳의 혼잡도를 주변 혼잡도라고 보여주지 않는다', () => {
  expect(show(5303).innerHTML).toBe('');
});

it('가까운 곳이면 보여준다', () => {
  show(1000);
  expect(screen.getByText('아차산')).toBeTruthy();
});
