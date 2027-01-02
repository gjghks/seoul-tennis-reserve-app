// @vitest-environment node
import { readFileSync } from 'node:fs';
import path from 'node:path';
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

it.each([
  ['구력 10년 중급', 1200], ['60대 초급', 1000], ['2부 상급', 1600], ['구력 5년', 1200], ['3년차', 1200],
  ['NTRP 3.5', 1300], ['ntrp3.5 중급', 1300], ['구력 10년, NTRP: 4.0', 1400], ['NTRP 10 초급', 1000],
  ['3.5', 1300], [' 4 ', 1400], ['3.0~3.5', 1200], ['3.5 - 4.0', 1300], ['7.5', 1200], ['10', 1200],
  ['중급', 1200], ['중상', 1400], ['', 1200], [null, 1200],
  // 숫자가 NTRP 앞에 있거나 사이에 괄호·약이 있는 경우
  ['4.5 NTRP', 1500], ['4 ntrp', 1400], ['4.5(NTRP)', 1500], ['3.0~3.5 NTRP', 1200], ['구력 3년 4.5NTRP', 1500],
  ['NTRP(4.5)', 1500], ['NTRP 약 4.5', 1500], ['NTRP: 약 [4.5]', 1500], ['NTRP 4.5.', 1500], ['NTRP 4.5점', 1500],
  ['4.5 NTRP 10년', 1500], ['구력 5년, NTRP 3.5', 1300], ['10 NTRP', 1200], ['NTRP 45 초급', 1000], ['NTRP 3년 초급', 1000],
  // 소수로 쓴 숫자 하나
  ['4.5 정도', 1500], ['4.5+', 1500], ['약 4.5', 1500], ['중급(3.5)', 1300], ['3.0~3.5 정도', 1200], ['4.5 대회 경험 많음', 1500], ['4.5부터 5.0', 1500],
  // 단위가 붙은 숫자는 수준이 아니다
  ['3.5년', 1200], ['4.5 년 초급', 1000], ['3.5~4.0년', 1200], ['구력 4.5', 1200], ['1.5부 상급', 1600], ['4.5대', 1200], ['6.5세', 1200],
  ['4.5개월', 1200], ['4.5 개월 초급', 1000], ['4.5회', 1200], ['4.5점', 1200], ['4.5 점', 1200], ['4.5%', 1200],
  ['4 정도', 1200], ['12.5', 1200], ['7.5 정도', 1200], ['0.5 정도', 1200], ['2026.5.3 대회', 1200],
])('상대 수준 %j은(는) %i점으로 계산한다', async (level, elo) => {
  const { user, record } = await createPlayer();
  await record(1, 'win', level);
  expect(await db.as(user, 'select opponent_elo from public.elo_history')).toEqual([{ opponent_elo: elo }]);
});

it.each(['20270102000002_ladder_opponent_level.sql', '20270102000004_ladder_level_forms.sql'])('%s은 이미 저장된 경기의 점수도 다시 계산한다', async (file) => {
  const { user, record, rating } = await createPlayer();
  await record(1, 'win', '구력 10년 중급');
  await db.admin('update public.player_profiles set singles_elo = 1204, singles_peak_elo = 1204 where user_id = $1', [user]);
  const sql = readFileSync(path.resolve(__dirname, '../migrations', file), 'utf8');
  await db.admin(sql.match(/^select public\.ladder_recompute[^;]+;/m)![0]);
  expect(await rating()).toMatchObject({ singles_elo: 1220, singles_peak_elo: 1220, singles_matches: 1 });
});

it('복원할 때 트리거를 끄면 기록이 그대로 돌아오고, 재계산하면 점수도 맞는다', async () => {
  const { user, record, rating } = await createPlayer(false);
  await record(1, 'win');
  await db.as(user, 'update public.player_profiles set ladder_opt_in = true where user_id = $1', [user]);
  await record(2, 'win');
  const before = await rating();
  await db.admin('create temp table saved as select * from public.game_records');
  await db.admin('delete from public.game_records');
  expect(await rating()).toMatchObject({ singles_elo: 1200 });

  await db.admin('set session_replication_role = replica');
  await db.admin('insert into public.game_records select * from saved');
  await db.admin('reset session_replication_role');
  expect(await db.admin('select * from public.game_records order by id')).toEqual(await db.admin('select * from saved order by id'));
  await db.admin('select public.ladder_recompute(user_id) from (select distinct user_id from public.game_records where ladder_rated) r');
  expect(await rating()).toEqual(before);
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

it('점수가 같으면 순위도 같고, 쪽을 나눠도 빠지거나 겹치지 않는다', async () => {
  const players = [await createPlayer(), await createPlayer(), await createPlayer(), await createPlayer()];
  for (const [index, player] of players.entries()) {
    for (let day = 1; day <= 5; day++) await player.record(day, index === 3 ? 'loss' : 'win');
  }
  const page = async (limit: number, offset: number) => (await db.anon<{ board: { total: number; players: { user_id: string; rank: number }[] } }>(
    'select public.get_leaderboard(p_limit => $1, p_offset => $2) as board', [limit, offset]))[0].board;
  const all = await page(50, 0);
  expect(all.total).toBe(4);
  expect(all.players.map((p) => p.rank)).toEqual([1, 1, 1, 4]);
  expect(all.players[3].user_id).toBe(players[3].user);
  const paged = (await Promise.all([0, 1, 2, 3].map((offset) => page(1, offset)))).flatMap((board) => board.players);
  expect(paged).toEqual(all.players);
});
