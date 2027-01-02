// @vitest-environment node
import { expect, it } from 'vitest';
import { setupTestDb } from './testDb';

const db = setupTestDb();

const when = `'2999-02-01', '10:00', '코트', '중구'`;
const TABLES = [
  ['match_posts', 'author_id', `play_date, play_time_start, court_name, district, match_type, title`, `${when}, 'singles', '같이 쳐요'`],
  ['court_transfers', 'seller_id', `play_date, play_time_start, court_name, district, title`, `${when}, '양도해요'`],
  ['game_records', 'user_id', `played_at, location_type, court_name, match_type, match_format, result`,
    `now(), 'custom', '코트', 'singles', '6game_1set', 'win'`],
  ['tournaments', 'creator_id', `title`, `'대회'`],
];

it.each(TABLES)('%s: 회원이 정한 id로 저장하고, 같은 id는 누구도 다시 쓸 수 없다', async (table, owner, columns, values) => {
  const [mine, other] = [await db.member('회원A'), await db.member('회원B')];
  const id = crypto.randomUUID();
  const create = (user: string) =>
    db.as(user, `insert into public.${table} (id, ${owner}, ${columns}) values ($1, $2, ${values}) returning id`, [id, user]);
  expect(await create(mine)).toEqual([{ id }]);
  for (const user of [mine, other]) await expect(create(user)).rejects.toMatchObject({ code: '23505' });
  expect(await db.admin(`select ${owner} as owner from public.${table} where id = $1`, [id])).toEqual([{ owner: mine }]);
});

it('같은 경기를 다시 보내도 래더 점수는 한 번만 바뀐다', async () => {
  const user = await db.member('회원A');
  await db.admin('insert into public.player_profiles (user_id, ladder_opt_in) values ($1, true)', [user]);
  const [table, owner, columns, values] = TABLES[2];
  const save = (id: string) => db.as(user, `insert into public.${table} (id, ${owner}, ${columns}) values ($1, $2, ${values})`, [id, user]);
  const rating = () => db.admin('select singles_elo, singles_matches from public.player_profiles where user_id = $1', [user]);
  const id = crypto.randomUUID();
  await save(id);
  const before = await rating();
  expect(before).toMatchObject([{ singles_matches: 1 }]);
  await expect(save(id)).rejects.toMatchObject({ code: '23505' });
  expect(await rating()).toEqual(before);
});
