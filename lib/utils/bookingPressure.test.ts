import { expect, it } from 'vitest';
import { bookingPressure } from './courtStatus';

it('counts only rounds that are open or full', () => {
  expect(bookingPressure(['접수중', '예약마감', '예약마감', '접수종료', '안내중', '예약일시중지'])).toEqual({ open: 1, full: 2, rate: 2 / 3 });
});

it('is 0 when every round has simply ended', () => {
  expect(bookingPressure(['접수종료', '접수종료'])).toEqual({ open: 0, full: 0, rate: 0 });
});
