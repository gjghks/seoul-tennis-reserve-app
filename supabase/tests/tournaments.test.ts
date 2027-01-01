// @vitest-environment node
import { expect, it } from 'vitest';
import { generateSingleEliminationBracket } from '@/lib/bracket-engine';
import { setupTestDb } from './testDb';

const db = setupTestDb();

type Match = {
  id: string; round: number; match_number: number; status: string; score: unknown;
  participant1_id: string | null; participant2_id: string | null; winner_id: string | null;
};

async function createTournament(names: string[]) {
  const owner = await db.member('주최자');
  const [{ id }] = await db.as<{ id: string }>(owner, `
    insert into public.tournaments (creator_id, title, match_type, format, scoring_format, max_participants)
    values ($1, '대회', 'singles', 'single_elimination', 'games_4', 8) returning id`, [owner]);
  // 앱처럼 문자열로 주고받는다. JS Date로 바꾸면 마이크로초가 사라져 항상 stale이 된다.
  const version = async () => (await db.admin<{ v: string }>('select updated_at::text as v from public.tournaments where id = $1', [id]))[0].v;
  const save = async (list: string[], v?: string, as = owner) => db.as(as,
    'select public.tournament_save_participants($1, $2::timestamptz, $3::jsonb)',
    [id, v ?? await version(), JSON.stringify(list.map((name, i) => ({ name, partner_name: null, seed_number: i + 1 })))]);
  const draw = async (v?: string) => {
    const entries = await db.as<{ id: string; seed: number }>(owner,
      'select id, seed_number as seed from public.tournament_participants where tournament_id = $1 order by created_at', [id]);
    const { matches } = generateSingleEliminationBracket(entries, 'seeded');
    await db.as(owner, `select public.tournament_draw($1, $2::timestamptz, 'seeded', $3::jsonb, null)`, [id, v ?? await version(), JSON.stringify(matches.map((m) => ({
      id: m.id, round: m.round, match_number: m.matchNumber, participant1_id: m.participant1Id, participant2_id: m.participant2Id,
      winner_id: m.winnerId, status: m.status, next_match_id: m.nextMatchId, court_number: null,
    })))]);
  };
  const matches = () => db.as<Match>(owner, 'select * from public.tournament_matches where tournament_id = $1 order by round, match_number', [id]);
  const record = (m: Match, winner: string | null, { confirm = false, as = owner } = {}) => db.as(as,
    `select public.tournament_record_result($1, $2, $3, '[{"p1":6,"p2":2}]'::jsonb, $4, $5, $6, $7)`,
    [id, m.id, winner, m.winner_id, m.participant1_id, m.participant2_id, confirm]);
  const status = async () => (await db.admin<{ status: string }>('select status from public.tournaments where id = $1', [id]))[0].status;
  await save(names);
  return { owner, id, version, save, draw, matches, record, status };
}

const FOUR = ['가', '나', '다', '라'];

it('결승까지 입력하면 승자가 올라가고 대회가 끝난다', async () => {
  const t = await createTournament(FOUR);
  expect(await t.status()).toBe('draft');
  await t.draw();
  expect(await t.status()).toBe('in_progress');
  let [m1, m2, final] = await t.matches();
  await expect(t.record(final, m1.participant1_id)).rejects.toThrow('not_ready');
  await t.record(m1, m1.participant1_id);
  await t.record(m2, m2.participant2_id);
  const winners = [m1.participant1_id, m2.participant2_id];
  [m1, m2, final] = await t.matches();
  expect([final.participant1_id, final.participant2_id]).toEqual(winners);
  await t.record(final, winners[1]);
  expect(await t.status()).toBe('completed');
});

it('앞 경기 승자를 바꾸면 확인을 받은 뒤 결승 결과를 지운다', async () => {
  const t = await createTournament(FOUR);
  await t.draw();
  let [m1, m2, final] = await t.matches();
  await t.record(m1, m1.participant1_id);
  await t.record(m2, m2.participant1_id);
  [m1, m2, final] = await t.matches();
  await t.record(final, final.participant1_id);

  await expect(t.record(m1, m1.participant2_id)).rejects.toThrow('downstream:1');
  expect((await t.matches())[2].winner_id).toBe(final.participant1_id); // 거절되면 아무것도 바뀌지 않는다.

  await t.record(m1, m1.participant2_id, { confirm: true });
  const after = (await t.matches())[2];
  expect(after).toMatchObject({ participant1_id: m1.participant2_id, participant2_id: m2.winner_id, winner_id: null, score: null, status: 'pending' });
  expect(await t.status()).toBe('in_progress');
});

it('부전승은 바로 올라가고 결과를 입력할 수 없다', async () => {
  const t = await createTournament(['가', '나', '다']);
  await t.draw();
  const all = await t.matches();
  const bye = all.find((m) => m.status === 'bye')!;
  const final = all.at(-1)!;
  expect([final.participant1_id, final.participant2_id]).toContain(bye.winner_id);
  await expect(t.record(bye, bye.winner_id)).rejects.toThrow('not_ready');
});

it('다른 화면에서 먼저 바뀌었으면 덮어쓰지 않는다', async () => {
  const t = await createTournament(FOUR);
  const old = await t.version();
  await t.save([...FOUR].reverse());
  await expect(t.save(FOUR, old)).rejects.toThrow('stale');
  await t.draw();
  const [m1] = await t.matches();
  await t.record(m1, m1.participant1_id);
  await expect(t.record(m1, m1.participant2_id)).rejects.toThrow('stale');
  await expect(t.save(FOUR)).rejects.toThrow('has_results');
});

it('정원을 넘길 수 없고, 경기하지 않은 사람은 승자가 될 수 없다', async () => {
  const t = await createTournament(FOUR);
  await expect(t.save(Array.from({ length: 9 }, (_, i) => `선수${i}`))).rejects.toThrow('too_many');
  await t.draw();
  const [m1, m2] = await t.matches();
  await expect(t.record(m1, m2.participant1_id)).rejects.toThrow('bad_winner');
});

it('주최자가 아니면 보거나 고칠 수 없다', async () => {
  const t = await createTournament(FOUR);
  await t.draw();
  const [m1] = await t.matches();
  const stranger = await db.member('구경꾼');
  for (const table of ['tournaments', 'tournament_participants', 'tournament_matches']) {
    expect(await db.as(stranger, `select * from public.${table}`)).toEqual([]);
    expect(await db.anon(`select * from public.${table}`)).toEqual([]);
  }
  await expect(t.save(FOUR, undefined, stranger)).rejects.toThrow('not_found');
  await expect(t.record(m1, m1.participant1_id, { as: stranger })).rejects.toThrow('not_found');
});

it('결과가 있거나 화면이 오래됐으면 다시 추첨할 수 없고, 취소한 대회는 바꿀 수 없다', async () => {
  const t = await createTournament(FOUR);
  const old = await t.version();
  await t.draw();
  await expect(t.draw(old)).rejects.toThrow('stale');
  const [m1, m2] = await t.matches();
  await db.as(t.owner, `update public.tournaments set status = 'cancelled' where id = $1`, [t.id]);
  await expect(t.draw()).rejects.toThrow('locked');
  await expect(t.save(FOUR)).rejects.toThrow('locked');
  await expect(t.record(m1, m1.participant1_id)).rejects.toThrow('locked');
  await db.as(t.owner, `update public.tournaments set status = 'in_progress' where id = $1`, [t.id]);
  await t.record(m1, m1.participant1_id);
  await expect(t.draw()).rejects.toThrow('has_results');
  expect((await t.matches())[1].id).toBe(m2.id);
});
