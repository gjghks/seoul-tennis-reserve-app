// @vitest-environment node
import { expect, it, vi } from 'vitest';
import { fetchWithin } from './fetchWithin';

it('정한 시간 안에 답이 없으면 끊고, 요청 내용은 그대로 보낸다', async () => {
  const fetchMock = vi.fn((_url: string, init: RequestInit) => new Promise((_, reject) => init.signal!.addEventListener('abort', () => reject(init.signal!.reason))));
  vi.stubGlobal('fetch', fetchMock);
  try {
    await expect(fetchWithin(20)('https://x', { method: 'POST' })).rejects.toThrow(/timeout/i);
    expect(fetchMock.mock.calls[0][1].method).toBe('POST');
  } finally {
    vi.unstubAllGlobals();
  }
});
