// @vitest-environment node
import { expect, it } from 'vitest';
import { setupTestDb } from './testDb';

const db = setupTestDb();

it('방문자 합계는 날짜가 1,000일을 넘어도 모두 더하고, 로그인하지 않아도 읽는다', async () => {
  await db.admin(`insert into public.site_visits (visit_date, visit_count)
    select (now() at time zone 'Asia/Seoul')::date - n, 2 from generate_series(0, 1499) n`);
  expect(await db.anon('select public.get_visit_counts() as counts')).toEqual([{ counts: { today: 2, total: 3000 } }]);
  await db.admin('delete from public.site_visits');
  expect(await db.anon('select public.get_visit_counts() as counts')).toEqual([{ counts: { today: 0, total: 0 } }]);
});
