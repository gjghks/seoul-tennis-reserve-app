// @vitest-environment node
import { expect, it } from 'vitest';
import { setupTestDb } from './testDb';

const db = setupTestDb();
const insert = `insert into public.court_status_cache (svc_id, status, svc_name, district, open_dates)
  values ('INDEP_X', '외부예약', '코트', '중구', '{2027-01-04,2027-01-05}')`;

it('예약 가능한 날은 서버만 쓸 수 있고 누구나 읽을 수 있다', async () => {
  const member = await db.member('회원');
  await expect(db.as(member, insert)).rejects.toThrow();
  await expect(db.anon(insert)).rejects.toThrow();
  await db.service(insert);
  await db.as(member, `update public.court_status_cache set open_dates = '{}'`).catch(() => {});
  await db.anon(`update public.court_status_cache set open_dates = '{}'`).catch(() => {});
  expect(await db.anon('select open_dates::text from public.court_status_cache')).toEqual([{ open_dates: '{2027-01-04,2027-01-05}' }]);
});

it('모르는 것(null)과 없는 것(빈 배열)을 구분해 저장한다', async () => {
  await db.service(`insert into public.court_status_cache (svc_id, status, svc_name, district, open_dates)
    values ('A', '외부예약', '가', '중구', null), ('B', '외부예약', '나', '중구', '{}')`);
  expect(await db.anon('select svc_id, open_dates::text from public.court_status_cache order by 1'))
    .toEqual([{ svc_id: 'A', open_dates: null }, { svc_id: 'B', open_dates: '{}' }]);
});
