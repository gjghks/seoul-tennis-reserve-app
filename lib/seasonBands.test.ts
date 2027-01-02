import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

it('계절마다 머리띠 바탕은 흰 글자를 읽을 수 있을 만큼 진하다', () => {
  const css = readFileSync('app/globals.css', 'utf8');
  const bands = [...css.matchAll(/\.court-pattern(?:-nb)? \{\s*background: ([^;]+);/g)].map((m) => m[1]);
  expect(bands).toHaveLength(12);
  for (const band of bands) {
    const stops = band.match(/#[0-9a-fA-F]{6}/g) ?? [];
    expect(stops, band).toHaveLength(2);
    for (const stop of stops) expect(1.05 / (luminance(stop) + 0.05), band).toBeGreaterThanOrEqual(6.5);
  }
});
