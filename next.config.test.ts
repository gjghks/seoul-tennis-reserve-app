// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { NextConfig } from 'next';
import nextPkg from 'next/package.json';
import sharp from 'sharp';

async function loadImages() {
  vi.resetModules();
  const mod = await import('./next.config');
  const config = mod.default as unknown as NextConfig;
  return config.images!;
}

function isAtLeast(version: string, min: [number, number, number]) {
  const parts = version.split('-')[0].split('.').map(Number);
  const i = min.findIndex((m, idx) => parts[idx] !== m);
  return i === -1 || parts[i] > min[i];
}

afterEach(() => vi.unstubAllEnvs());

describe('next.config images', () => {
  // Image optimizer RCE advisories: GHSA-2xp9-vwfh-vxw4, GHSA-2464-fhr4-w9xw, GHSA-7qx7-33qx-rqx2 (next),
  // GHSA-wq5f-xc86-pv6w (sharp). /_next/image may only be on with the patched versions installed.
  it('serves /_next/image only with patched next and sharp versions', async () => {
    expect((await loadImages()).unoptimized).toBeFalsy();
    expect(isAtLeast(nextPkg.version, [16, 4, 5])).toBe(true);
    expect(isAtLeast(sharp.versions.sharp!, [0, 35, 5])).toBe(true);
  });

  it('allows only this project\'s public storage, never every Supabase project', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://myproject.supabase.co');
    const patterns = ((await loadImages()).remotePatterns ?? []) as { hostname: string; pathname?: string }[];
    expect(patterns.filter((p) => p.hostname.includes('supabase'))).toEqual([
      { protocol: 'https', hostname: 'myproject.supabase.co', pathname: '/storage/v1/object/public/**' },
    ]);
  });

  it('allows no Supabase host when the URL is not configured', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', '');
    const patterns = ((await loadImages()).remotePatterns ?? []) as { hostname: string }[];
    expect(patterns.some((p) => p.hostname.includes('supabase'))).toBe(false);
  });
});

describe('next.config Content-Security-Policy', () => {
  async function connectSrc(source: string) {
    vi.resetModules();
    const config = (await import('./next.config')).default as unknown as NextConfig;
    const rule = (await config.headers!()).find((r) => r.source === source)!;
    const csp = rule.headers.find((h) => h.key === 'Content-Security-Policy')!.value;
    return csp.split('; ').find((d) => d.startsWith('connect-src '))!.split(' ');
  }

  // https://developers.google.com/tag-platform/security/guides/csp
  it('lets Google Analytics reach every host it sends measurements to', async () => {
    expect(await connectSrc('/(.*)')).toEqual(expect.arrayContaining([
      'https://www.googletagmanager.com', 'https://*.google-analytics.com', 'https://*.google.com',
    ]));
  });

  it('keeps Google out of shared tournament pages', async () => {
    expect((await connectSrc('/tournaments/share/:path*')).filter((h) => h.includes('google'))).toEqual([]);
  });
});

it('연결이 돌아와도 페이지를 스스로 새로 불러오지 않는다 (쓰던 글이 지워진다)', async () => {
  vi.resetModules();
  const init = vi.fn((options: { reloadOnOnline?: boolean }) => { void options; return (config: NextConfig) => config; });
  vi.doMock('@serwist/next', () => ({ default: init }));
  await import('./next.config');
  vi.doUnmock('@serwist/next');
  expect(init.mock.calls[0][0].reloadOnOnline).toBe(false);
});
