// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const requestedYears = async (now: string) => {
  vi.useFakeTimers({ now: new Date(now), toFake: ['Date'] });
  const fetchMock = vi.fn(async (_url: string) => ({
    ok: true,
    json: async () => ({ response: { header: { resultCode: '00' }, body: { items: [] } } }),
  }));
  vi.stubGlobal('fetch', fetchMock);
  const { getSeoulDustAlertStatus } = await import('./airkoreaApi');
  await getSeoulDustAlertStatus();
  return fetchMock.mock.calls.map(([url]) => new URL(url).searchParams.get('year'));
};

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv('AIRKOREA_API_KEY', 'k');
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it('uses the KST year and still finds alerts issued just before New Year', async () => {
  expect(await requestedYears('2026-12-31T15:00:00Z')).toEqual(['2027', '2026']); // 1/1 00:00 KST
});

it('asks for one year the rest of the time', async () => {
  expect(await requestedYears('2026-12-31T14:59:00Z')).toEqual(['2026']);
  vi.resetModules();
  expect(await requestedYears('2027-01-02T15:00:00Z')).toEqual(['2027']); // 1/3 00:00 KST
});

it('stops repeating an old alert when the lookup keeps failing', async () => {
  const start = new Date('2027-03-01T00:00:00Z').getTime();
  vi.useFakeTimers({ now: start, toFake: ['Date'] });
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  const item = { sn: '1', districtName: '서울', itemCode: 'PM10', issueGbn: '주의보', issueVal: '160', clearDate: '--' };
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ response: { header: { resultCode: '00' }, body: { items: [item] } } }) })));
  const { getSeoulDustAlertStatus } = await import('./airkoreaApi');
  expect((await getSeoulDustAlertStatus()).hasAlert).toBe(true);
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('down')));
  vi.setSystemTime(start + 2 * 3600_000);
  expect((await getSeoulDustAlertStatus()).hasAlert).toBe(true);
  vi.setSystemTime(start + 3 * 3600_000 + 1);
  await expect(getSeoulDustAlertStatus()).rejects.toThrow('down');
});

const seoulAlert = { sn: '1', districtName: '서울', itemCode: 'PM10', issueGbn: '경보', issueVal: '320', clearDate: '--' };
const answer = (items: object[]) => ({ ok: true, json: async () => ({ response: { header: { resultCode: '00' }, body: { items } } }) });
const byYear = (answers: Record<string, object[] | Error>) =>
  vi.fn(async (url: string) => {
    const found = answers[new URL(url).searchParams.get('year')!];
    if (found instanceof Error) throw found;
    return answer(found);
  });
const NEW_YEAR = new Date('2027-01-01T00:00:00Z').getTime();
const startAt = async (now: number, fetchMock: ReturnType<typeof vi.fn>) => {
  vi.useFakeTimers({ now, toFake: ['Date'] });
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.stubGlobal('fetch', fetchMock);
  return (await import('./airkoreaApi')).getSeoulDustAlertStatus;
};

it.each([['2027', '2026'], ['2026', '2027']])('shows an alert found in %s even when the %s lookup fails', async (found, failed) => {
  const get = await startAt(NEW_YEAR, byYear({ [found]: [seoulAlert], [failed]: new Error('down') }));
  expect(await get()).toMatchObject({ hasAlert: true, highestLevel: '경보' });
});

it('does not say there is no alert when only one of the two years answered', async () => {
  const get = await startAt(NEW_YEAR, byYear({ 2027: [], 2026: new Error('down') }));
  await expect(get()).rejects.toThrow('down');
});

it('asks again only for the year that failed, a minute later', async () => {
  const fetchMock = byYear({ 2027: [], 2026: new Error('down') });
  const get = await startAt(NEW_YEAR, fetchMock);
  await expect(get()).rejects.toThrow('down');
  await expect(get()).rejects.toThrow('down');
  expect(fetchMock).toHaveBeenCalledTimes(2);

  const recovered = byYear({ 2027: [], 2026: [] });
  vi.stubGlobal('fetch', recovered);
  vi.setSystemTime(NEW_YEAR + 61_000);
  expect((await get()).hasAlert).toBe(false);
  expect(recovered).toHaveBeenCalledTimes(1);
});

it('asks for the new year at midnight even though the old answer is still fresh', async () => {
  const fetchMock = byYear({ 2026: [], 2027: [seoulAlert] });
  const midnight = new Date('2026-12-31T15:00:00Z').getTime();
  const get = await startAt(midnight - 60_000, fetchMock);
  expect((await get()).hasAlert).toBe(false);
  vi.setSystemTime(midnight);
  expect((await get()).hasAlert).toBe(true);
});

it('shares one lookup between visitors who arrive together', async () => {
  const fetchMock = vi.fn(async () => answer([]));
  const get = await startAt(new Date('2027-03-01T00:00:00Z').getTime(), fetchMock);
  await Promise.all([get(), get(), get()]);
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it('reports when an old answer was received, not when it was repeated', async () => {
  const start = new Date('2027-03-01T00:00:00Z').getTime();
  const get = await startAt(start, byYear({ 2027: [seoulAlert] }));
  await get();
  vi.stubGlobal('fetch', byYear({ 2027: new Error('down') }));
  vi.setSystemTime(start + 2 * 3600_000);
  expect((await get()).updatedAt).toBe(new Date(start).toISOString());
});
