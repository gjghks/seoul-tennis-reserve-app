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
