// @vitest-environment node
import { expect, it } from 'vitest';
import { setupTestDb } from './testDb';

const db = setupTestDb();

async function createPlayer(optIn = true) {
  const user = await db.member(`선수${crypto.randomUUID().slice(0, 8)}`);
  await db.as(user, 'insert into public.player_profiles (user_id, ladder_opt_in) values ($1, $2)', [user, optIn]);
  const record = async (day: number, result: string, level: string | null = null, type = 'singles') => (await db.as<{ id: string; ladder_rated: boolean }>(user, `
    insert into public.game_records (user_id, played_at, location_type, court_name, match_type, match_format, result, opponent_level, ladder_rated)
    values ($1, $2, 'custom', '코트', $3, '6game_1set', $4, $5, true) returning id, ladder_rated`,
  [user, `2027-01-${String(day).padStart(2, '0')}T10:00:00+09:00`, type, result, level]))[0];
  const rating = async () => (await db.admin(
    'select singles_elo, singles_peak_elo, singles_matches, doubles_elo, doubles_matches from public.player_profiles where user_id = $1', [user]))[0];
  return { user, record, rating };
}

it('이기면 오르고, 지우면 그 경기가 없던 점수로 돌아간다', async () => {
  const { user, record, rating } = await createPlayer();
  const { id } = await record(1, 'win');
  expect(await rating()).toMatchObject({ singles_elo: 1220, singles_peak_elo: 1220, singles_matches: 1, doubles_elo: 1200 });
  await record(2, 'win', null, 'mixed_doubles');
  expect(await rating()).toMatchObject({ singles_elo: 1220, doubles_elo: 1215, doubles_matches: 1 });
  await db.as(user, 'delete from public.game_records where id = $1', [id]);
  expect(await rating()).toMatchObject({ singles_elo: 1200, singles_peak_elo: 1200, singles_matches: 0, doubles_elo: 1215 });
  expect(await db.as(user, 'select result from public.elo_history')).toHaveLength(1);
});

it('결과를 고치면 처음부터 다시 계산한다', async () => {
  const { user, record, rating } = await createPlayer();
  const { id } = await record(1, 'win');
  await record(2, 'retired');
  await db.as(user, `update public.game_records set result = 'loss' where id = $1`, [id]);
  expect(await rating()).toMatchObject({ singles_elo: 1180, singles_peak_elo: 1200, singles_matches: 1 });
});

it('나중에 입력한 지난 경기도 경기 날짜 순서로 계산한다', async () => {
  const [late, ordered] = [await createPlayer(), await createPlayer()];
  await ordered.record(1, 'loss', 'NTRP 5.0'); await ordered.record(2, 'win', '초급');
  await late.record(2, 'win', '초급'); await late.record(1, 'loss', 'NTRP 5.0');
  expect(await late.rating()).toEqual(await ordered.rating());
});

it('래더에 참여하지 않을 때 쓴 기록은 반영되지 않고, 값을 직접 켤 수도 없다', async () => {
  const { user, record, rating } = await createPlayer(false);
  const row = await record(1, 'win');
  expect(row.ladder_rated).toBe(false);
  await db.as(user, 'update public.player_profiles set ladder_opt_in = true where user_id = $1', [user]);
  const [updated] = await db.as<{ ladder_rated: boolean }>(user, 'update public.game_records set ladder_rated = true where id = $1 returning ladder_rated', [row.id]);
  expect(updated.ladder_rated).toBe(false);
  expect(await rating()).toMatchObject({ singles_elo: 1200, singles_matches: 0 });
});

it('점수와 이력을 직접 바꿀 수 없다', async () => {
  const { user } = await createPlayer();
  const other = await db.member('새회원');
  await expect(db.as(user, 'update public.player_profiles set singles_elo = 3000 where user_id = $1', [user])).rejects.toThrow('permission denied');
  await expect(db.as(other, 'insert into public.player_profiles (user_id, singles_elo) values ($1, 3000)', [other])).rejects.toThrow('permission denied');
  await expect(db.as(user, `insert into public.elo_history (user_id, match_type, elo_before, elo_after, elo_change, result)
    values ($1, 'singles', 1200, 3000, 1800, 'win')`, [user])).rejects.toThrow('permission denied');
  await expect(db.as(user, 'select public.ladder_recompute($1)', [user])).rejects.toThrow('permission denied');
});

it('순위표에는 참여 중이고 5경기 이상인 회원만, 공개해도 되는 값만 나온다', async () => {
  const [ranked, few, out] = [await createPlayer(), await createPlayer(), await createPlayer()];
  for (let day = 1; day <= 5; day++) { await ranked.record(day, 'win'); await out.record(day, 'win'); }
  await few.record(1, 'win');
  await db.as(out.user, 'update public.player_profiles set ladder_opt_in = false where user_id = $1', [out.user]);
  const [{ board }] = await db.anon<{ board: { total: number; players: Record<string, unknown>[] } }>('select public.get_leaderboard() as board');
  expect(board.total).toBe(1);
  expect(board.players[0]).toMatchObject({ user_id: ranked.user, rank: 1, matches_played: 5, is_provisional: true });
  expect(Object.keys(board.players[0]).sort()).toEqual(['elo', 'is_provisional', 'matches_played', 'nickname', 'peak_elo', 'rank', 'user_id']);
});

it('앱이 프로필을 저장하는 방식(upsert)을 두 번 해도 저장된다', async () => {
  const user = await db.member('새회원');
  const save = (ntrp: number) => db.as<{ ntrp_rating: string }>(user, `
    insert into public.player_profiles (user_id, ntrp_rating, ladder_opt_in) values ($1, $2, true)
    on conflict (user_id) do update set user_id = excluded.user_id, ntrp_rating = excluded.ntrp_rating, ladder_opt_in = excluded.ladder_opt_in
    returning ntrp_rating`, [user, ntrp]);
  await save(3);
  expect(Number((await save(3.5))[0].ntrp_rating)).toBe(3.5);
});
