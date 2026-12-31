// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest';
import Image from './opengraph-image';

afterEach(() => vi.unstubAllGlobals());

it('draws the share image without downloading anything', async () => {
  const fetchMock = vi.fn(async (input: unknown) => {
    throw new Error(`unexpected download: ${input}`);
  });
  vi.stubGlobal('fetch', fetchMock);
  const png = Buffer.from(await (await Image()).arrayBuffer());
  expect(png.subarray(1, 4).toString()).toBe('PNG');
  expect(png.length).toBeGreaterThan(10_000);
});
