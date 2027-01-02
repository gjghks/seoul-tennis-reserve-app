// @vitest-environment node
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { GET } from './route';

let session: unknown = { data: { user: { id: 'u1' } }, error: null };
const getCached = vi.fn((): unknown => null);
const fetchCourts = vi.fn(async (): Promise<unknown> => []);
vi.mock('@/lib/seoulApi', () => ({ getCachedTennisData: () => getCached(), fetchTennisAvailability: () => fetchCourts() }));

let records: object[] = [
  // 2027-01-01 08:00 KST, still December in UTC
  { played_at: '2026-12-31T23:00:00+00:00', result: 'win', match_type: 'singles', court_name: 'A', cost: null },
  { played_at: '2026-12-31T14:00:00+00:00', result: 'loss', match_type: 'singles', court_name: 'A', cost: null },
];

vi.mock('@/lib/supabaseServer', () => ({
  createServerSupabaseClient: async () => ({
    auth: { getUser: async () => session },
    from: () => ({ select: () => ({ eq: () => ({ order: async () => ({ data: records, error: null }) }) }) }),
  }),
}));

const originalTz = process.env.TZ;
beforeAll(() => {
  process.env.TZ = 'UTC'; // the production container
});
afterAll(() => {
  if (originalTz === undefined) delete process.env.TZ;
  else process.env.TZ = originalTz;
});
afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
  session = { data: { user: { id: 'u1' } }, error: null };
});

describe('GET /api/records/stats monthly_activity', () => {
  it('groups matches by KST month on a UTC server', async () => {
    vi.useFakeTimers({ now: new Date('2026-12-31T23:30:00Z'), toFake: ['Date'] }); // 2027-01-01 08:30 KST
    const res = await GET(new NextRequest('http://localhost/api/records/stats'));
    const { stats } = await res.json();
    expect(stats.monthly_activity).toHaveLength(12);
    expect(stats.monthly_activity[0].month).toBe('2026-02');
    expect(stats.monthly_activity.slice(-2)).toEqual([
      { month: '2026-12', total: 1, wins: 0 },
      { month: '2027-01', total: 1, wins: 1 },
    ]);
  });
});

const stats = async () => (await (await GET(new NextRequest('http://localhost/api/records/stats'))).json()).stats;

it.each([
  [{ name: 'AuthRetryableFetchError' }, 500],
  [{ name: 'AuthSessionMissingError', status: 400 }, 200],
])('로그인 확인 오류 %j', async (error, status) => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  session = { data: { user: null }, error };
  expect((await GET(new NextRequest('http://localhost/api/records/stats'))).status).toBe(status);
});

describe('most_played_court', () => {
  const visit = (court_name: string, district: string, court_id: string | null = null) =>
    ({ played_at: '2026-12-31T14:00:00+00:00', result: 'win', match_type: 'singles', cost: null, court_name, district, court_id });
  const visits = [
    visit('목동테니스장', '양천구'),
    visit('목동테니스장', '양천구'),
    visit('7월계남테니스실내A코트(평일주간)', '구로구', 'JUL'),
    visit('1월계남테니스실내B코트(평일야간/주말)', '구로구', 'JAN'),
    visit('1월계남테니스실내A코트(평일주간)', '구로구'),
  ];

  it('회차와 시간대가 달라도 시설로 센다', async () => {
    records = visits;
    getCached.mockReturnValueOnce({ data: [{ SVCID: 'JAN', SVCNM: '1월계남테니스실내B코트(평일야간/주말)', AREANM: '구로구', PLACENM: '계남근린공원' }] });
    expect((await stats()).most_played_court).toEqual({ name: '계남근린공원', count: 3 });
    expect(fetchCourts).not.toHaveBeenCalled();
  });

  it('코트 목록을 받지 못해도 예약명으로 센다', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    records = visits;
    fetchCourts.mockRejectedValueOnce(new Error('down'));
    expect((await stats()).most_played_court).toEqual({ name: '계남테니스실내', count: 3 });
  });

  it('코트 목록이 늦으면 기다리지 않는다', async () => {
    vi.useFakeTimers();
    records = visits;
    fetchCourts.mockReturnValueOnce(new Promise(() => {}));
    const pending = stats();
    await vi.advanceTimersByTimeAsync(3000);
    expect((await pending).most_played_court.count).toBe(3);
  });
});
