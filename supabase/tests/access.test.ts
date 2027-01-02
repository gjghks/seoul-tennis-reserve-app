// @vitest-environment node
import { expect, it } from 'vitest';
import { setupTestDb } from './testDb';

const db = setupTestDb();

it('모든 표에 RLS가 켜져 있고 서버가 읽을 수 있다', async () => {
  const tables = await db.admin<{ name: string; rls: boolean; service: boolean }>(`
    select relname as name, relrowsecurity as rls, has_table_privilege('service_role', oid, 'select') as service
    from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' order by 1`);
  expect(tables.length).toBeGreaterThan(15);
  expect(tables.filter((t) => !t.rls || !t.service)).toEqual([]);
});

it('권한을 높여 실행되는 함수는 정해진 것만 회원이 부를 수 있다', async () => {
  const callable = await db.admin<{ name: string; anon: boolean }>(`
    select proname as name, has_function_privilege('anon', oid, 'execute') as anon
    from pg_proc
    where pronamespace = 'public'::regnamespace and prosecdef and prorettype <> 'trigger'::regtype
      and has_function_privilege('authenticated', oid, 'execute')
    order by 1`);
  // 늘어나면 함수 안에서 auth.uid()를 확인하는지 살핀 뒤 추가한다.
  expect(callable).toEqual([
    { name: 'get_leaderboard', anon: true },
    { name: 'increment_site_visit', anon: true },
    { name: 'match_decide_application', anon: false },
    { name: 'match_withdraw_application', anon: false },
    { name: 'transfer_decide_interest', anon: false },
    { name: 'transfer_withdraw_interest', anon: false },
  ]);
});

it('가입하면 프로필 행이 생기고, 남의 개인정보는 볼 수 없다', async () => {
  const [a, b] = [await db.member('회원A'), await db.member('회원B')];
  expect(await db.as(a, 'select id, nickname from public.users')).toEqual([{ id: a, nickname: '회원A' }]);
  expect(await db.as(a, `update public.users set nickname = '바꿈' where id = $1 returning id`, [b])).toEqual([]);
  expect(await db.anon('select id from public.users')).toEqual([]);
});

it('회원은 계정 삭제 함수를 부를 수 없다', async () => {
  const [a, b] = [await db.member('회원A'), await db.member('회원B')];
  await expect(db.as(a, 'select public.delete_user_account($1)', [b])).rejects.toThrow('permission denied');
  await expect(db.anon('select public.delete_user_account($1)', [b])).rejects.toThrow('permission denied');
});

it('탈퇴하면 그 회원을 가리키는 행이 하나도 남지 않고, 다른 회원의 글은 다시 열린다', async () => {
  const [gone, other] = [await db.member('떠남'), await db.member('남음')];
  const [post] = await db.admin<{ id: string }>(`
    insert into public.match_posts (author_id, play_date, play_time_start, court_name, district, match_type, title)
    values ($1, '2027-02-01', '10:00', '코트', '중구', 'singles', '같이 쳐요') returning id`, [other]);
  const [transfer] = await db.admin<{ id: string }>(`
    insert into public.court_transfers (seller_id, play_date, play_time_start, court_name, district, title)
    values ($1, '2027-02-01', '10:00', '코트', '중구', '양도해요') returning id`, [other]);
  const [application] = await db.as<{ id: string }>(gone,
    'insert into public.match_applications (post_id, applicant_id) values ($1, $2) returning id', [post.id, gone]);
  const [interest] = await db.as<{ id: string }>(gone,
    'insert into public.transfer_interests (transfer_id, buyer_id) values ($1, $2) returning id', [transfer.id, gone]);
  await db.as(other, `select public.match_decide_application($1, $2, 'accepted')`, [post.id, application.id]);
  await db.as(other, `select public.transfer_decide_interest($1, $2, 'accepted')`, [transfer.id, interest.id]);
  await db.admin('insert into public.player_profiles (user_id, ladder_opt_in) values ($1, true)', [gone]);
  await db.admin(`insert into public.game_records (user_id, played_at, location_type, court_name, match_type, match_format, result)
    values ($1, now(), 'custom', '코트', 'singles', '6game_1set', 'win')`, [gone]);
  await db.admin(`insert into public.tournaments (creator_id, title, match_type, format, scoring_format)
    values ($1, '대회', 'singles', 'single_elimination', 'games_4')`, [gone]);

  await db.service('select public.delete_user_account($1)', [gone]);

  const references = await db.admin<{ tbl: string; col: string }>(`
    select o.conrelid::regclass::text as tbl, a.attname as col
    from pg_constraint o join pg_attribute a on a.attrelid = o.conrelid and a.attnum = o.conkey[1]
    where o.contype = 'f' and o.confrelid in ('auth.users'::regclass, 'public.users'::regclass)`);
  expect(references.length).toBeGreaterThan(10);
  for (const { tbl, col } of references) {
    expect([tbl, await db.admin(`select 1 from ${tbl} where ${col} = $1`, [gone])]).toEqual([tbl, []]);
  }
  // 로그인 계정도 지울 수 있다.
  await db.admin('delete from auth.users where id = $1', [gone]);
  expect(await db.admin('select status, accepted_count from public.match_posts where id = $1', [post.id]))
    .toEqual([{ status: 'open', accepted_count: 0 }]);
  expect(await db.admin('select status from public.court_transfers where id = $1', [transfer.id])).toEqual([{ status: 'available' }]);
});

it('탈퇴하는 동안 수락된 신청도 지운 뒤 글의 인원을 다시 센다', async () => {
  const [gone, author] = [await db.member('떠남'), await db.member('글쓴이')];
  const [post] = await db.as<{ id: string }>(author, `
    insert into public.match_posts (author_id, play_date, play_time_start, court_name, district, match_type, title)
    values ($1, '2999-02-01', '10:00', '코트', '중구', 'singles', '같이 쳐요') returning id`, [author]);
  const [application] = await db.as<{ id: string }>(gone,
    'insert into public.match_applications (post_id, applicant_id) values ($1, $2) returning id', [post.id, gone]);

  // 연결이 하나뿐이라 동시에 실행할 수 없어, 신청을 지우는 문장 바로 앞에 작성자의 수락을 끼워 넣는다.
  const [{ definition }] = await db.admin<{ definition: string }>(
    `select pg_get_functiondef('public.delete_user_account(uuid)'::regprocedure) as definition`);
  const raced = definition.replace(/(with \w+ as \(\s*)?delete from public\.match_applications/, `
    perform set_config('request.jwt.claim.sub', '${author}', true);
    perform public.match_decide_application('${post.id}', '${application.id}', 'accepted');
    $&`);
  expect(raced).not.toBe(definition);
  await db.admin(raced);

  const [{ counts }] = await db.service<{ counts: Record<string, number> }>('select public.delete_user_account($1) as counts', [gone]);
  expect(counts.match_applications).toBe(1);
  expect(await db.admin('select status, accepted_count, auto_closed from public.match_posts where id = $1', [post.id]))
    .toEqual([{ status: 'open', accepted_count: 0, auto_closed: false }]);
});
