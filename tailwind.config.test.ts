// @vitest-environment node
import postcss from 'postcss';
import tailwindcss from 'tailwindcss';
import { expect, it } from 'vitest';
import { resolvePmColorNeo } from '@/lib/airQualityApi';
import { MAP_PROVIDERS } from '@/lib/utils/mapNavigation';
import config from './tailwind.config.js';

it('lib에 적힌 색 class도 CSS로 만들어진다', async () => {
  const content = (config.content as string[]).filter((path) => path.startsWith('./lib/'));
  const { root } = await postcss([tailwindcss({ ...config, content })]).process('@tailwind utilities;', { from: undefined });
  const built = new Set<string>();
  root.walkRules((rule) => { built.add(rule.selector.replace(/\\/g, '')); });
  const used = [...MAP_PROVIDERS.map((p) => p.colorNeo.split(' ')[0]), ...[50, 90].map((v) => resolvePmColorNeo('pm25', v).split(' ')[0])];
  expect(used.filter((name) => !built.has(`.${name}`))).toEqual([]);
}, 30_000);
