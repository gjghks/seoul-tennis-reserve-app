import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

const swr = vi.hoisted(() => ({ data: undefined as unknown }));
vi.mock('swr', () => ({ default: () => ({ data: swr.data, isLoading: false }) }));
vi.mock('@/lib/cn', () => ({ useThemeClass: () => (_: string, minimal: string) => minimal }));
vi.mock('@/components/ui/MapAppSelector', () => ({ default: () => null }));

import ParkingSection from './ParkingSection';

const lot = (name: string, payYn: boolean, rates: number, addRates: number) => ({
  name, type: 'NP', capacity: 14, payYn, rates, timeRates: 30, addRates, addTimeRates: 10, address: '', lat: 37.5, lng: 127,
});
const open = () => {
  render(<ParkingSection lat={37.5} lng={127} isNeoBrutalism={false} />);
  fireEvent.click(screen.getByRole('button', { name: /주변 주차장/ }));
};
beforeEach(() => { swr.data = undefined; });

it('유료인데 요금이 없으면 무료라고 하지 않는다', () => {
  swr.data = { area: '', areaCode: '', parking: [lot('대화주차장', true, 0, 0)] };
  open();
  expect(screen.getByText('유료 (요금 정보 없음)').className).not.toContain('green');
  expect(screen.queryByText('무료')).toBeNull();
});

it('무료와 요금이 있는 주차장은 그대로 보여준다', () => {
  swr.data = { area: '', areaCode: '', parking: [lot('가', false, 0, 0), lot('나', true, 3000, 0), lot('다', true, 0, 500)] };
  open();
  expect(screen.getByText('무료').className).toContain('green');
  expect(screen.getByText('3,000원/30분')).toBeTruthy();
  expect(screen.getByText('30분 무료 / +500원·10분')).toBeTruthy();
});

it('요금의 시간 단위를 모르면 0분이라고 하지 않고, 모르는 주차장 종류는 기타로 적는다', () => {
  swr.data = { area: '', areaCode: '', parking: [{ ...lot('뚝섬1주차장', true, 1000, 200), type: 'BP', timeRates: 0 }] };
  open();
  expect(screen.getByText('유료 (요금 정보 없음)')).toBeTruthy();
  expect(screen.getByText('기타')).toBeTruthy();
  expect(document.body.textContent).not.toMatch(/0분|BP/);
});
