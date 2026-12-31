// @vitest-environment node
// check-health.sh를 가짜 curl로 실행해 통계 작업이 멈춘 것을 알아채는지 본다. 다른 점검은 결과를 보지 않는다.
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'health-test-'));
  const fakes = {
    curl: 'case "$*" in *api/trends*) [ -n "$TRENDS" ] || exit 22; echo "$TRENDS";; *api/popular-courts*) [ -n "$POPULAR" ] || exit 22; echo "$POPULAR";; *) exit 22;; esac',
    docker: 'exit 1', systemctl: 'exit 1', journalctl: 'exit 1', sleep: 'exit 0',
  };
  for (const [name, body] of Object.entries(fakes)) {
    writeFileSync(join(dir, name), `#!/bin/bash\n${body}\n`);
    chmodSync(join(dir, name), 0o755);
  }
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString().replace('Z', '+00:00');
const trends = (at: string | null) => JSON.stringify({ dailyTrends: [{ day: '2026-12-31' }], period: { from: hoursAgo(168), to: hoursAgo(0) }, lastSnapshotAt: at });
const popular = (at: string | null) => JSON.stringify({ courts: at ? [{ name: '시설' }] : [], updatedAt: at });

function health(TRENDS: string, POPULAR: string) {
  const { stdout, status } = spawnSync('bash', [resolve('deploy/check-health.sh')], {
    encoding: 'utf8', timeout: 10_000,
    env: { ...process.env, PATH: `${dir}:${process.env.PATH}`, HOME: dir, TRENDS, POPULAR },
  });
  const result = (name: string) => stdout.split('\n').find((line) => line.slice(6).trim() === name)?.slice(0, 4).trim();
  return { snapshots: result('snapshots'), popular: result('popular'), status };
}

it.each([
  ['제때 갱신됨', trends(hoursAgo(4)), popular(hoursAgo(19)), 'OK', 'OK'],
  ['한 번 빠짐', trends(hoursAgo(12.5)), popular(hoursAgo(25)), 'OK', 'OK'],
  ['계속 멈춤', trends(hoursAgo(16)), popular(hoursAgo(43)), 'FAIL', 'FAIL'],
  ['기록이 없음', trends(null), popular(null), 'FAIL', 'FAIL'],
  ['시각이 깨짐', trends('어제'), popular('어제'), 'FAIL', 'FAIL'],
  ['앱이 응답하지 않음', '', '', 'FAIL', 'FAIL'],
])('통계 작업: %s', (_, trendsBody, popularBody, snapshots, popularResult) => {
  expect(health(trendsBody, popularBody)).toEqual({ snapshots, popular: popularResult, status: 1 });
});
