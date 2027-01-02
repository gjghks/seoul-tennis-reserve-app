import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

// .gitignore가 *.png를 빼므로, 새 사진은 git add -f로 넣어야 운영에도 올라간다
it('코트 정보가 쓰는 사진은 모두 저장소에 들어 있다', () => {
  const used = ['independentCourts.ts', 'facilityEnrichment.data.ts'].flatMap((file) =>
    [...readFileSync(`lib/data/${file}`, 'utf8').matchAll(/'(\/images\/courts\/[^']+)'/g)].map((m) => `public${m[1]}`),
  );
  const tracked = new Set(
    execFileSync('git', ['-c', 'core.quotePath=false', 'ls-files', 'public/images/courts'], { encoding: 'utf8' }).split('\n'),
  );
  expect(used.length).toBeGreaterThan(0);
  expect([...new Set(used)].filter((file) => !tracked.has(file))).toEqual([]);
});
