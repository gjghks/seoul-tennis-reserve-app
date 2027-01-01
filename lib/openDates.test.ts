import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const { result, query } = vi.hoisted(() => ({ result: vi.fn(), query: vi.fn() }));
vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({ from: () => ({ select: () => ({ eq: (_: string, id: string) => { query(id); return { maybeSingle: result }; } }) }) }),
}));
import { getOpenDates } from './openDates';

const row = (open_dates: string[] | null, open_dates_at: string | null = '2027-01-01T06:00:00+00:00') => result.mockResolvedValue({ data: { open_dates, open_dates_at }, error: null });

beforeEach(() => {
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'http://x');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'k');
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2027-01-01T06:30:00Z'));
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); vi.restoreAllMocks(); result.mockReset(); query.mockReset(); });

it('수집하는 코트의 날짜와 확인 시각을 준다', async () => {
  row(['2027-01-04']);
  expect(await getOpenDates('INDEP_GS001')).toEqual({ dates: ['2027-01-04'], checkedAt: '2027-01-01T06:00:00+00:00' });
});

it('가능한 날이 없는 것과 모르는 것을 구분한다', async () => {
  row([]);
  expect(await getOpenDates('INDEP_JN003')).toMatchObject({ dates: [] });
  row(null);
  expect(await getOpenDates('INDEP_JN003')).toBeNull();
});

it('2시간이 지났거나 읽지 못하면 쓰지 않는다', async () => {
  row(['2027-01-04'], '2027-01-01T04:29:00+00:00');
  expect(await getOpenDates('INDEP_GS001')).toBeNull();
  row(['2027-01-04'], null);
  expect(await getOpenDates('INDEP_GS001')).toBeNull();
  result.mockResolvedValue({ data: null, error: { message: 'x' } });
  expect(await getOpenDates('INDEP_GS001')).toBeNull();
  result.mockRejectedValue(new Error('network'));
  expect(await getOpenDates('INDEP_GS001')).toBeNull();
});

it('수집하지 않는 코트는 DB를 읽지 않는다', async () => {
  expect(await getOpenDates('S2601010000')).toBeNull();
  expect(await getOpenDates('INDEP_SP001')).toBeNull();
  expect(query).not.toHaveBeenCalled();
});
