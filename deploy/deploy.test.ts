// @vitest-environment node
// deploy.sh를 가짜 docker·curl·git으로 실행한다. 실제 서버와 Docker는 쓰지 않는다.
import { spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

// 셸을 여러 번 띄우므로 컴퓨터가 바쁘면 기본 5초를 넘긴다.
vi.setConfig({ testTimeout: 30_000 });

let dir: string;
const state = (name: string) => (existsSync(join(dir, 'state', name)) ? readFileSync(join(dir, 'state', name), 'utf8').trim() : '');
const setState = (name: string, value: string) => writeFileSync(join(dir, 'state', name), value);

const FAKES = {
  git: '[ "$1" = rev-parse ] && echo abc1234; exit 0',
  sleep: 'exit 0',
  // 이미지 이름이 곧 상태다: good*은 200, bad*는 500, hang*은 제한 시간이 없으면 끝없이 기다린다.
  curl: `
case "$(cat "$S/running" 2>/dev/null)" in
  good*) printf 200;;
  bad*) printf 500;;
  hang*) case " $* " in *" -m "*|*" --max-time "*) printf 000; exit 28;; esac; exec /bin/sleep 60;;
  *) printf 000; exit 7;;
esac`,
  docker: `
echo "$*" >> "$S/calls"
tag() { echo "$S/\${1#seoul-tennis:}"; }
case "$1 $2" in
  "image inspect") [ -s "$(tag "$3")" ];;
  "image prune"|"builder prune") [ -z "\${PRUNE_FAILS:-}" ];;
  "inspect "*) [ -s "$S/running" ] && cat "$S/running";;
  "tag "*) case "$2" in seoul-tennis:*) cat "$(tag "$2")";; *) echo "$2";; esac > "$S/tmp" && mv "$S/tmp" "$(tag "$3")";;
  "compose "*)
    case " $* " in
      *" build "*) [ -z "\${BUILD_FAILS:-}" ] || exit 1; echo "$NEW_IMAGE" > "$S/latest";;
      *" ps "*) [ -s "$S/running" ] && echo container;;
      *" logs "*) echo app-log;;
      *" up "*)
        n=$(( $(cat "$S/ups" 2>/dev/null || echo 0) + 1 )); echo "$n" > "$S/ups"
        # 터널 이미지를 받지 못하면 compose는 앱을 건드리기 전에 실패한다.
        [ -z "\${TUNNEL_FAILS:-}" ] || [ "\${*: -1}" = app ] || { echo "pull error" >&2; exit 1; }
        [ -z "\${HANGUP:-}" ] || kill -HUP "$(cat "$S/deploy.pid")" 2>/dev/null
        case " \${UP_FAILS:-} " in *" $n "*) : > "$S/running"; echo "up error" >&2; exit 1;; esac
        cp "$S/latest" "$S/running";;
    esac;;
esac`,
};

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'deploy-test-'));
  for (const d of ['deploy', 'bin', 'state', 'home']) mkdirSync(join(dir, d));
  copyFileSync(resolve('deploy/deploy.sh'), join(dir, 'deploy/deploy.sh'));
  for (const [name, body] of Object.entries(FAKES)) {
    writeFileSync(join(dir, 'bin', name), `#!/bin/bash\nS="${dir}/state"\n${body}\n`);
    chmodSync(join(dir, 'bin', name), 0o755);
  }
  setState('latest', 'good-old');
  setState('running', 'good-old');
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

function deploy(env: Record<string, string> = {}) {
  const run = spawnSync('bash', ['-c', 'echo $$ > "$0/state/deploy.pid"; exec bash "$0/deploy/deploy.sh" master', dir], {
    encoding: 'utf8',
    timeout: 10_000,
    killSignal: 'SIGKILL',
    env: { ...process.env, HOME: join(dir, 'home'), PATH: `${join(dir, 'bin')}:${process.env.PATH}`, DEPLOY_LOCK: join(dir, 'lock'), NEW_IMAGE: 'good-new', ...env },
  });
  return { code: run.status, out: run.stdout + run.stderr, running: state('running'), latest: state('latest'), prev: state('prev') };
}

it('새 버전이 정상이면 그대로 쓰고 이전 버전을 남겨 둔다', () => {
  expect(deploy()).toMatchObject({ code: 0, running: 'good-new', latest: 'good-new', prev: 'good-old' });
});

it('빌드가 실패하면 떠 있는 버전을 건드리지 않는다', () => {
  expect(deploy({ BUILD_FAILS: '1' })).toMatchObject({ code: 1, running: 'good-old', latest: 'good-old' });
});

it('새 버전이 오류를 내면 이전 버전으로 되돌린다', () => {
  const r = deploy({ NEW_IMAGE: 'bad-new' });
  expect(r).toMatchObject({ code: 1, running: 'good-old', latest: 'good-old' });
  expect(r.out).toContain('rolled back');
});

it('교체 명령이 실패해도 이전 버전으로 되돌리고 원인을 서버에 남긴다', () => {
  const r = deploy({ UP_FAILS: '1' });
  expect(r).toMatchObject({ code: 1, running: 'good-old', latest: 'good-old' });
  expect(r.out).toContain('rolled back');
  expect(readFileSync(join(dir, 'home/seoul-tennis-logs/failed-abc1234.log'), 'utf8')).toContain('up error');
});

it('새 버전이 응답 없이 멈추면 기다리다 이전 버전으로 되돌린다', () => {
  expect(deploy({ NEW_IMAGE: 'hang-new' })).toMatchObject({ code: 1, running: 'good-old', latest: 'good-old' });
});

it('되돌리는 명령이 한 번 실패하면 다시 시도한다', () => {
  expect(deploy({ UP_FAILS: '1 2' })).toMatchObject({ code: 1, running: 'good-old', latest: 'good-old' });
});

it('되돌리기도 끝내 실패하면 그렇다고 알린다', () => {
  const r = deploy({ UP_FAILS: '1 2 3 4 5 6 7 8 9' });
  expect(r.code).toBe(1);
  expect(r.out).toContain('rollback also');
});

it('터널 갱신만 실패하면 앱은 살아 있다고 구분해 알린다', () => {
  const r = deploy({ TUNNEL_FAILS: '1' });
  expect(r).toMatchObject({ code: 1, running: 'good-old', latest: 'good-old' });
  expect(r.out).toContain('app is serving');
  expect(r.out).not.toContain('site may be down');
});

it('배포 중에 접속이 끊겨도 되돌리기를 끝낸다', () => {
  expect(deploy({ HANGUP: '1', NEW_IMAGE: 'bad-new' })).toMatchObject({ code: 1, running: 'good-old', latest: 'good-old' });
});

it('중간에 끊긴 배포가 남긴 고장 난 이미지를 되돌릴 버전으로 삼지 않는다', () => {
  setState('latest', 'bad-interrupted'); // 빌드만 끝나고 교체되지 않았다
  expect(deploy({ NEW_IMAGE: 'bad-new' })).toMatchObject({ code: 1, running: 'good-old', latest: 'good-old' });
});

it('떠 있는 버전이 고장 나 있으면 전에 남긴 정상 버전을 지킨다', () => {
  setState('prev', 'good-older');
  setState('running', 'bad-old');
  setState('latest', 'bad-old');
  expect(deploy({ NEW_IMAGE: 'bad-new' })).toMatchObject({ code: 1, running: 'good-older', latest: 'good-older' });
});

it('배포는 됐는데 뒷정리만 실패하면 배포 실패로 알리지 않는다', () => {
  expect(deploy({ PRUNE_FAILS: '1' })).toMatchObject({ code: 0, running: 'good-new' });
});

it('빌드 캐시는 나이가 아니라 크기로 제한한다', () => {
  expect(deploy({}).code).toBe(0);
  expect(state('calls')).toMatch(/builder prune -f --max-used-space 10GB/);
});
