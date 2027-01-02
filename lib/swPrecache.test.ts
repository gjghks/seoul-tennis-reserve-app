// @vitest-environment node
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, it, vi } from 'vitest';
import { PRECACHED_PUBLIC_FILES } from './swCacheRules';

const serwist = vi.hoisted(() => ({ init: vi.fn((_options: Record<string, unknown>) => (config: unknown) => config) }));
vi.mock('@serwist/next', () => ({ default: serwist.init }));

const root = path.resolve(__dirname, '..');
const exists = (file: string) => existsSync(path.join(root, 'public', file));

it('빌드가 이 목록만 미리 저장하게 한다', async () => {
  await import('../next.config');
  expect(serwist.init).toHaveBeenCalledWith(expect.objectContaining({ globPublicPatterns: PRECACHED_PUBLIC_FILES }));
});

it('목록의 파일이 모두 있고 코트 사진은 들어가지 않는다', () => {
  expect(PRECACHED_PUBLIC_FILES.filter((file) => !exists(file))).toEqual([]);
  // 패턴을 쓰면 사진이 섞여 들어올 수 있어 파일 이름만 적는다.
  expect(PRECACHED_PUBLIC_FILES.filter((file) => /[*?{[(!]/.test(file) || file.startsWith('images/courts'))).toEqual([]);
});

it('알림에 쓰는 아이콘을 미리 저장한다', () => {
  const worker = readFileSync(path.join(root, 'app/sw.ts'), 'utf8');
  const icons = [...worker.matchAll(/(?:icon|badge): "\/([^"]+)"/g)].map((match) => match[1]);
  expect(icons).toHaveLength(2);
  expect(PRECACHED_PUBLIC_FILES).toEqual(expect.arrayContaining(icons));
});

it('manifest의 아이콘은 미리 저장하지 않아도 모두 받을 수 있다', () => {
  const manifest = JSON.parse(readFileSync(path.join(root, 'public/manifest.json'), 'utf8')) as { icons: { src: string }[] };
  expect(manifest.icons.filter(({ src }) => !exists(src))).toEqual([]);
});
