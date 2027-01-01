// @vitest-environment node
import { expect, it } from 'vitest';
import { setupTestDb } from './testDb';

const db = setupTestDb();

it('한 회원은 시설마다 후기를 하나만 쓸 수 있다', async () => {
  const [member, other] = [await db.member('회원A'), await db.member('회원B')];
  const write = (user: string, court: string, place: string | null) => db.as(user, `
    insert into public.reviews (user_id, court_id, court_name, district, place_name, rating, content)
    values ($1, $2, '코트', '중구', $3, 5, '열 글자가 넘는 후기입니다')`, [user, court, place]);
  await write(member, 'S1', '테니스장');
  await expect(write(member, 'S2', '테니스장')).rejects.toThrow('reviews_user_facility_unique');
  // 시설 이름을 비우거나 공백을 붙여 피할 수 없다.
  await expect(write(member, 'S2', null)).rejects.toThrow('null value');
  for (const place of ['', ' ', '테니스장 ', ' 테니스장']) {
    await expect(write(member, 'S2', place), JSON.stringify(place)).rejects.toThrow('reviews_place_name_trimmed');
  }
  await write(member, 'S2', '다른 테니스장');
  await write(other, 'S1', '테니스장');
});
