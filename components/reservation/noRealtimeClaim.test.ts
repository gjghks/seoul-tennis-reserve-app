// @vitest-environment node
import { execFileSync } from 'node:child_process';
import { expect, it } from 'vitest';

// 서울시 자료의 접수중·마감은 하루 두 번만 바뀐다. 예약 현황을 실시간이라고 안내하지 않는다.
it('예약 현황을 실시간이라고 하는 문구가 없다', () => {
  const lines = execFileSync('grep', ['-rn', '--include=*.tsx', '--include=manifest.json', '실시간', 'app', 'components', 'public'], { encoding: 'utf8' }).split('\n');
  const allowed = /날씨|기상|기온|대기|미세먼지|실시간 데이터 연동|스코어|실시간 알림|app\/(privacy|terms)\//;
  expect(lines.filter((line) => line && !allowed.test(line))).toEqual([]);
});
