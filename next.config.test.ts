// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { NextConfig } from 'next';

async function loadImages() {
  vi.resetModules();
  const mod = await import('./next.config');
  const config = mod.default as unknown as NextConfig;
  return config.images!;
}

afterEach(() => vi.unstubAllEnvs());

describe('next.config images', () => {
  it('disables the /_next/image endpoint while next/sharp have known RCE advisories', async () => {
    expect((await loadImages()).unoptimized).toBe(true);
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
