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
