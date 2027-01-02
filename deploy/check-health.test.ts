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
  // serve: 줄마다 한 번의 응답. 부를 때마다 다음 줄을 쓰고, 빈 줄이나 끝난 뒤는 오류(-f)로 답한다.
  const serve = 'serve() { echo x >> "$HOME/$1"; local body; body=$(sed -n "$(wc -l < "$HOME/$1")p" <<<"${!1}"); [ -n "$body" ] || exit 22; echo "$body"; }';
  const fakes = {
    curl: serve + '\ncase "$*" in *api/trends*) [ -n "$TRENDS" ] || exit 22; echo "$TRENDS";; *api/popular-courts*) [ -n "$POPULAR" ] || exit 22; echo "$POPULAR";; *api/weather*) serve WEATHER;; *api/dust-alert*) serve DUST;; *) exit 22;; esac',
    docker: '[ "$1" = logs ] || exit 1; echo -e "$LOGS"', systemctl: 'exit 1', journalctl: 'exit 1', sleep: 'exit 0',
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

function health(TRENDS: string, POPULAR: string, LOGS = '', { WEATHER = '', DUST = '' } = {}) {
  const { stdout, status } = spawnSync('bash', [resolve('deploy/check-health.sh')], {
    encoding: 'utf8', timeout: 10_000,
    env: { ...process.env, PATH: `${dir}:${process.env.PATH}`, HOME: dir, TRENDS, POPULAR, LOGS, WEATHER, DUST },
  });
  const result = (name: string) => stdout.split('\n').find((line) => line.slice(6).trim() === name)?.slice(0, 4).trim();
  return { snapshots: result('snapshots'), popular: result('popular'), official: result('official'), external: result('ext. courts'), weather: result('weather'), dust: result('dust alert'), status, stdout };
}

it.each([
  ['제때 갱신됨', trends(hoursAgo(4)), popular(hoursAgo(19)), 'OK', 'OK'],
  ['한 번 빠짐', trends(hoursAgo(12.5)), popular(hoursAgo(25)), 'OK', 'OK'],
  ['계속 멈춤', trends(hoursAgo(16)), popular(hoursAgo(43)), 'FAIL', 'FAIL'],
  ['기록이 없음', trends(null), popular(null), 'FAIL', 'FAIL'],
  ['시각이 깨짐', trends('어제'), popular('어제'), 'FAIL', 'FAIL'],
  ['앱이 응답하지 않음', '', '', 'FAIL', 'FAIL'],
])('통계 작업: %s', (_, trendsBody, popularBody, snapshots, popularResult) => {
  expect(health(trendsBody, popularBody)).toMatchObject({ snapshots, popular: popularResult, status: 1 });
});

const bad = '[official-status] 0/20 failed (Error: status badge not found)';
it.each([
  ['확인할 코트가 없음', '', 'OK'],
  ['가끔 실패', [bad, bad, '[official-status] 20/20 ok'].join('\\n'), 'OK'],
  ['계속 실패', [bad, bad, bad].join('\\n'), 'FAIL'],
])('공식 페이지 확인: %s', (_, logs, expected) => {
  expect(health('', '', logs).official).toBe(expected);
});

const run = (result: string) => `[scrape-external] ${result}`;
it.each([
  ['모두 정상', ['ok', 'ok', 'ok'], 'OK'],
  ['서로 다른 시설이 한 번씩 실패', ['failed: INDEP_A', 'failed: INDEP_B', 'failed: INDEP_C,INDEP_A'], 'OK'],
  ['같은 시설이 두 번만 실패', ['failed: INDEP_A', 'ok', 'failed: INDEP_A'], 'OK'],
  ['같은 시설이 계속 실패', ['failed: INDEP_A,INDEP_B', 'failed: INDEP_B', 'failed: INDEP_C,INDEP_B'], 'FAIL'],
  ['저장이 계속 실패', ['failed: db', 'failed: error', 'failed: db'], 'FAIL'],
  ['세 번째 전부터는 보지 않음', ['failed: INDEP_A', 'failed: INDEP_A', 'failed: INDEP_A', 'ok'], 'OK'],
  ['이름이 겹쳐도 다른 시설', ['failed: INDEP_A1', 'failed: INDEP_A', 'failed: INDEP_A11'], 'OK'],
])('외부 코트 수집: %s', (_, results, expected) => {
  expect(health('', '', results.map(run).join('\\n')).external).toBe(expected);
});

const weather = (temperature: number | null) => JSON.stringify({ temperature, humidity: 37, sky: null });
const dust = JSON.stringify({ hasAlert: false, alerts: [] });
it.each([
  ['정상', [weather(-3.9)], [dust], 'OK', 'OK'],
  ['잠깐 끊겼다가 세 번째에 돌아옴', [weather(null), '', weather(0)], ['', '', dust], 'OK', 'OK'],
  ['날씨만 계속 비어 있음', [weather(null), weather(null), weather(null), weather(1)], [dust], 'FAIL', 'OK'],
  ['경보만 계속 오류', [weather(21)], ['', '', '', dust], 'OK', 'FAIL'],
])('날씨와 미세먼지 경보: %s', (_, weatherBodies, dustBodies, expectedWeather, expectedDust) => {
  const result = health('', '', '', { WEATHER: weatherBodies.join('\n'), DUST: dustBodies.join('\n') });
  expect(result).toMatchObject({ weather: expectedWeather, dust: expectedDust });
  expect(result.stdout).not.toMatch(/temperature|hasAlert/);
});
