// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { setupTestDb } from './testDb';

const db = setupTestDb();

const when = { play_date: '2027-02-01', play_time_start: '10:00', play_time_end: '12:00', court_name: '코트', district: '중구' };
const text = { title: '제목입니다', description: '설명' };
const updated = { updated_at: '2027-01-02T00:00:00Z' };
const match = {
  court_id: 'S1', location_type: 'seoul_court', match_type: 'singles', ntrp_min: 3, ntrp_max: 4, skill_level: 'any',
  max_participants: 2, cost_per_person: 1000,
};

/** 앱의 API(app/api/matching, transfers, reviews)가 쓰는 칸. API가 새 칸을 쓰면 마이그레이션의 grant와 함께 늘린다. */
const APP_WRITES = [
  {
    table: 'match_posts', owner: 'author_id', name: 'author_name',
    insert: { id: crypto.randomUUID(), ...when, ...text, ...match },
    update: { ...when, ...text, ...match, ...updated, status: 'closed' },
    locked: ['id', 'created_at', 'accepted_count', 'auto_closed'],
  },
  {
    table: 'court_transfers', owner: 'seller_id', name: 'seller_name',
    insert: { id: crypto.randomUUID(), ...when, ...text, court_id: 'S1', original_price: 1000, asking_price: 500, is_free: false },
    update: { ...when, ...text, ...updated, original_price: 0, asking_price: 0, is_free: true, status: 'completed' },
    locked: ['id', 'created_at', 'buyer_id', 'buyer_name'],
  },
  {
    table: 'reviews', owner: 'user_id', name: null,
    insert: {
      court_id: 'S1', court_name: '코트', district: '중구', place_name: '코트', rating: 5,
      content: '열 글자가 넘는 후기입니다', images: [],
    },
    update: { rating: 4, content: '열 글자가 넘는 고친 후기', images: [], ...updated },
    locked: ['id', 'created_at', 'court_id', 'place_name'],
  },
];

describe.each(APP_WRITES)('$table', ({ table, owner, name, insert, update, locked }) => {
  const create = (user: string, extra: Record<string, unknown> = {}) => {
    const values: Record<string, unknown> = { [owner]: user, ...(name && { [name]: '회원A' }), ...insert, ...extra };
    const columns = Object.keys(values);
    const marks = columns.map((_, i) => `$${i + 1}`);
    return db.as<{ id: string }>(user, `insert into public.${table} (${columns.join()}) values (${marks.join()}) returning *`, Object.values(values));
  };

  it('앱이 쓰는 칸은 모두 쓸 수 있다', async () => {
    const user = await db.member('회원A');
    const [{ id }] = await create(user);
    const sets = Object.keys(update).map((column, i) => `${column} = $${i + 2}`).join();
    expect(await db.as(user, `update public.${table} set ${sets} where id = $1 returning id`, [id, ...Object.values(update)])).toEqual([{ id }]);
  });

  it('작성 시각처럼 시스템이 정하는 칸은 쓸 수 없다', async () => {
    const user = await db.member('회원A');
    await expect(create(user, { created_at: '2099-01-01' })).rejects.toThrow('permission denied');
    const [{ id }] = await create(user);
    for (const column of locked) {
      await expect(db.as(user, `update public.${table} set ${column} = ${column} where id = $1`, [id]), column).rejects.toThrow('permission denied');
    }
  });
});

it('신청과 관심 표시도 정해진 칸만 쓸 수 있다', async () => {
  const [owner, member] = [await db.member('글쓴이'), await db.member('신청자')];
  const [post] = await db.as<{ id: string }>(owner, `
    insert into public.match_posts (author_id, play_date, play_time_start, court_name, district, match_type, title)
    values ($1, '2027-02-01', '10:00', '코트', '중구', 'singles', '같이 쳐요') returning id`, [owner]);
  const [transfer] = await db.as<{ id: string }>(owner, `
    insert into public.court_transfers (seller_id, play_date, play_time_start, court_name, district, title)
    values ($1, '2027-02-01', '10:00', '코트', '중구', '양도해요') returning id`, [owner]);
  for (const [table, parent, who, whoName, id] of [
    ['match_applications', 'post_id', 'applicant_id', 'applicant_name', post.id],
    ['transfer_interests', 'transfer_id', 'buyer_id', 'buyer_name', transfer.id],
  ]) {
    await expect(db.as(member, `insert into public.${table} (${parent}, ${who}, created_at) values ($1, $2, '2000-01-01')`, [id, member]), table)
      .rejects.toThrow('permission denied');
    await db.as(member, `insert into public.${table} (${parent}, ${who}, ${whoName}, message) values ($1, $2, '신청자', '안녕하세요')`, [id, member]);
  }
});

it('쓸 수 있는 칸은 앱이 쓰는 칸과 정확히 같고, 비회원은 아무 칸도 쓸 수 없다', async () => {
  const expected = Object.fromEntries(APP_WRITES.map(({ table, owner, name, insert, update }) =>
    [table, { insert: [owner, ...(name ? [name] : []), ...Object.keys(insert)].sort(), update: Object.keys(update).sort() }]));
  expected.match_applications = { insert: ['applicant_id', 'applicant_name', 'message', 'post_id'], update: [] };
  expected.transfer_interests = { insert: ['buyer_id', 'buyer_name', 'message', 'transfer_id'], update: [] };

  const columns = (role: string, table: string, privilege: string) => db.admin<{ name: string }>(`
    select attname as name from pg_attribute
    where attrelid = $2::regclass and attnum > 0 and not attisdropped and has_column_privilege($1, attrelid, attnum, $3)`, [role, `public.${table}`, privilege])
    .then((rows) => rows.map((row) => row.name).sort());
  for (const [table, writes] of Object.entries(expected)) {
    for (const privilege of ['insert', 'update'] as const) {
      expect(await columns('authenticated', table, privilege), `${table} ${privilege}`).toEqual(writes[privilege]);
      expect(await columns('anon', table, privilege), `anon ${table} ${privilege}`).toEqual([]);
    }
  }
});

it('이름을 넣을 때 회원 행을 잠가, 동시에 닉네임을 바꿔도 옛 이름이 남지 않는다', async () => {
  // 연결이 하나뿐이라 동시 실행은 시험할 수 없어 잠금이 있는지만 본다.
  const [{ definition }] = await db.admin<{ definition: string }>(`select pg_get_functiondef('public.set_member_name()'::regprocedure) as definition`);
  expect(definition).toContain('for share');
});
