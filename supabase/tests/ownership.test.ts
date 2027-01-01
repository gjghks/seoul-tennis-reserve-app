// @vitest-environment node
import { expect, it, vi } from 'vitest';
import { setupTestDb } from './testDb';

// 모든 표를 차례로 확인해 컴퓨터가 바쁘면 기본 5초를 넘긴다.
vi.setConfig({ testTimeout: 30_000 });

const db = setupTestDb();

/** 로그인하지 않아도 읽을 수 있는 표. 늘리기 전에 개인정보가 없는지 확인한다. */
const PUBLIC_TABLES = ['court_status_cache', 'court_transfers', 'match_posts', 'popular_courts_cache', 'reservation_snapshots', 'reviews', 'site_visits'];
/** 누구나 쓸 수 있는 표 */
const OPEN_INSERT = ['feedback'];

/** 모든 표에 한 줄 이상 넣는다(popular_courts_cache는 마이그레이션이 넣는다). 새 표를 만들면 여기에도 추가한다. */
async function seedEveryTable() {
  const [victim, buyer] = [await db.member('피해자'), await db.member('구매자')];
  const insert = async (table: string, values: Record<string, unknown>) => {
    const columns = Object.keys(values);
    const [row] = await db.admin<{ id: string }>(
      `insert into public.${table} (${columns.join()}) values (${columns.map((_, i) => `$${i + 1}`).join()}) returning *`, Object.values(values));
    return row?.id;
  };
  const when = { play_date: '2027-02-01', play_time_start: '10:00', court_name: '코트', district: '중구', title: '제목입니다' };
  const post = await insert('match_posts', { ...when, author_id: victim, match_type: 'singles' });
  await insert('match_applications', { post_id: post, applicant_id: buyer });
  await insert('match_post_contacts', { post_id: post, contact_type: 'kakao', contact_info: 'secret' });
  const transfer = await insert('court_transfers', { ...when, seller_id: victim });
  await insert('transfer_interests', { transfer_id: transfer, buyer_id: buyer });
  await insert('transfer_contacts', { transfer_id: transfer, contact_type: 'kakao', contact_info: 'secret' });
  const tournament = await insert('tournaments', { creator_id: victim, title: '대회' });
  await insert('tournament_participants', { tournament_id: tournament, name: '참가자' });
  await insert('tournament_matches', { tournament_id: tournament, round: 1, match_number: 1 });
  await insert('player_profiles', { user_id: victim, ladder_opt_in: true });
  // 래더에 참여 중이라 elo_history도 함께 생긴다.
  await insert('game_records', {
    user_id: victim, played_at: '2027-01-01T10:00:00+09:00', location_type: 'custom', court_name: '코트',
    match_type: 'singles', match_format: '6game_1set', result: 'win', notes: '비공개 메모',
  });
  await insert('favorites', { user_id: victim, svc_id: 'S1', svc_name: '코트', district: '중구' });
  await insert('reviews', { user_id: victim, court_id: 'S1', court_name: '코트', district: '중구', place_name: '코트', rating: 5, content: '열 글자가 넘는 후기입니다' });
  await insert('alert_settings', { user_id: victim, alert_type: 'favorite_available', target_id: 'S1', target_name: '코트' });
  await insert('push_subscriptions', { user_id: victim, endpoint: 'https://push.example', keys_auth: 'a', keys_p256dh: 'b' });
  await insert('feedback', { category: 'bug', content: '문의 내용입니다' });
  await insert('court_status_cache', { svc_id: 'S1', svc_name: '코트', district: '중구', status: '접수중' });
  await insert('reservation_snapshots', { district: '중구' });
  await insert('tennis_snapshot_cache', { snapshot: '[]', court_count: 0 });
  await insert('site_visits', { visit_date: '2027-01-01' });
}

/** 회원이 쓸 수 있는 열 */
const columnsFor = async (table: string, privilege: 'insert' | 'update') => (await db.admin<{ name: string }>(`
  select a.attname as name from pg_attribute a
  where a.attrelid = $1::regclass and a.attnum > 0 and not a.attisdropped and a.attidentity = '' and a.attgenerated = ''
    and has_column_privilege('authenticated', a.attrelid, a.attnum, $2)
  order by a.attnum`, [`public.${table}`, privilege])).map((c) => c.name);

/** 결과 줄 수. 표 권한이 없으면 0으로 본다. */
const affected = (rows: Promise<unknown[]>) => rows.then((r) => r.length, (error: Error) => {
  if (/permission denied/.test(error.message)) return 0;
  throw error;
});

it('모르는 회원과 비회원은 공개된 표만 읽고, 어떤 표의 남의 행도 만들거나 고치거나 지울 수 없다', async () => {
  await seedEveryTable();
  const stranger = await db.member('구경꾼');
  await db.admin('delete from public.users where id = $1', [stranger]); // 본인 행이 결과에 섞이지 않게 한다.
  const tables = (await db.admin<{ name: string }>(
    `select relname as name from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' order by 1`)).map((t) => t.name);

  for (const table of tables) {
    const name = `public.${table}`;
    const rows = await db.admin<{ row: unknown }>(`select to_jsonb(t) as row from ${name} t limit 1`);
    expect([table, rows.length]).toEqual([table, 1]);

    const readable = PUBLIC_TABLES.includes(table);
    expect([table, 'read', await affected(db.as(stranger, `select * from ${name}`)) > 0]).toEqual([table, 'read', readable]);
    expect([table, 'anon', await affected(db.anon(`select * from ${name}`)) > 0]).toEqual([table, 'anon', readable]);

    // 조건에서 열을 읽지 않아야 SELECT 정책이 UPDATE 정책의 구멍을 가리지 않는다.
    await db.admin('create or replace function pg_temp.touched() returns trigger language plpgsql as $$ begin raise exception \'touched\'; end $$');
    await db.admin(`create trigger zz_touched before update or delete on ${name} for each row execute function pg_temp.touched()`);
    const [column] = await columnsFor(table, 'update');
    if (column) {
      const value = (rows[0].row as Record<string, unknown>)[column];
      expect([table, 'update', await affected(db.as(stranger, `update ${name} set ${column} = $1`, [value]))]).toEqual([table, 'update', 0]);
    }
    expect([table, 'delete', await affected(db.as(stranger, `delete from ${name}`))]).toEqual([table, 'delete', 0]);
    await db.admin(`drop trigger zz_touched on ${name}`);

    const columns = (await columnsFor(table, 'insert')).join();
    const copy = columns
      ? db.as(stranger, `insert into ${name} (${columns}) select ${columns} from jsonb_populate_record(null::${name}, $1::jsonb)`, [JSON.stringify(rows[0].row)])
      : Promise.reject(new Error('permission denied'));
    await expect(copy, `${table} insert`).rejects.toThrow(OPEN_INSERT.includes(table) ? 'duplicate key' : /row-level security|permission denied/);
  }
});

it('사진 목록은 본인 폴더만 볼 수 있고, 남의 폴더에 올리거나 지울 수 없다', async () => {
  const [owner, stranger] = [await db.member('주인'), await db.member('구경꾼')];
  for (const bucket of ['record-images', 'review-images']) {
    await db.admin('insert into storage.objects (id, bucket_id, name) values (gen_random_uuid(), $1, $2)', [bucket, `${owner}/1.webp`]);
  }
  await db.admin('grant all on storage.objects to anon, authenticated');
  expect(await db.as(owner, 'select name from storage.objects')).toHaveLength(2);
  expect(await db.as(stranger, 'select name from storage.objects')).toEqual([]);
  expect(await db.anon('select name from storage.objects')).toEqual([]);
  expect(await db.as(stranger, 'delete from storage.objects returning name')).toEqual([]);
  for (const bucket of ['record-images', 'review-images']) {
    await expect(db.as(stranger, 'insert into storage.objects (id, bucket_id, name) values (gen_random_uuid(), $1, $2)', [bucket, `${owner}/2.webp`]))
      .rejects.toThrow('row-level security');
  }
});
