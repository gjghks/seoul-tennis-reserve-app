// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { setupTestDb } from './testDb';

const db = setupTestDb();

const POST = `(author_id, author_name, play_date, play_time_start, court_name, district, match_type, title)
  values ($1, $2, '2027-02-01', '10:00', '코트', '중구', 'singles', '같이 쳐요')`;
const TRANSFER = `(seller_id, seller_name, play_date, play_time_start, court_name, district, title)
  values ($1, $2, '2027-02-01', '10:00', '코트', '중구', '양도해요')`;

/** owner의 글에 붙는 행까지 포함해, member가 자기 행을 name으로 만든다. */
const TABLES = [
  { table: 'match_posts', id: 'author_id', name: 'author_name', parent: null, insert: `insert into public.match_posts ${POST}` },
  { table: 'court_transfers', id: 'seller_id', name: 'seller_name', parent: null, insert: `insert into public.court_transfers ${TRANSFER}` },
  {
    table: 'match_applications', id: 'applicant_id', name: 'applicant_name', parent: `insert into public.match_posts ${POST}`,
    insert: 'insert into public.match_applications (applicant_id, applicant_name, post_id) values ($1, $2, $3)',
  },
  {
    table: 'transfer_interests', id: 'buyer_id', name: 'buyer_name', parent: `insert into public.court_transfers ${TRANSFER}`,
    insert: 'insert into public.transfer_interests (buyer_id, buyer_name, transfer_id) values ($1, $2, $3)',
  },
];

describe.each(TABLES)('$table', ({ table, id, name, parent, insert }) => {
  async function setup(nickname: string | null) {
    const [owner, member] = [await db.member('글쓴이'), await db.member(nickname)];
    const extra = parent ? [(await db.as<{ id: string }>(owner, `${parent} returning id`, [owner, '']))[0].id] : [];
    const create = (as: string, forged: string) => db.as<{ id: string; name: string }>(as, `${insert} returning id, ${name} as name`, [as, forged, ...extra]);
    return { owner, member, create };
  }

  it('남의 이름으로 써도 본인 닉네임이 저장된다', async () => {
    const { member, create } = await setup('본인');
    const [row] = await create(member, '글쓴이');
    expect(row.name).toBe('본인');
  });

  it('나중에 이름이나 주인을 바꿀 수 없다', async () => {
    const { owner, member, create } = await setup('본인');
    const [row] = await create(member, '본인');
    // 회원의 쓰기 권한과 상관없이 트리거가 막는지 보려고 관리자로 고친다.
    const [renamed] = await db.admin<{ name: string }>(`update public.${table} set ${name} = '가짜' where id = $1 returning ${name} as name`, [row.id]);
    expect(renamed.name).toBe('본인');
    await expect(db.admin(`update public.${table} set ${id} = $2 where id = $1`, [row.id, owner])).rejects.toThrow('member_cannot_change');
  });

  it('닉네임을 바꾸면 이미 쓴 글의 이름도 바뀌어, 그 닉네임을 이어받은 회원의 글로 보이지 않는다', async () => {
    const { owner, member, create } = await setup('옛이름');
    const [row] = await create(member, '옛이름');
    await db.as(member, `update public.users set nickname = '새이름' where id = $1`, [member]);
    await db.as(owner, `update public.users set nickname = '옛이름' where id = $1`, [owner]);
    expect(await db.admin(`select ${name} as name from public.${table} where id = $1`, [row.id])).toEqual([{ name: '새이름' }]);
  });

  it('닉네임이 없으면 쓸 수 없고, 다른 회원으로도 쓸 수 없다', async () => {
    const { owner, member, create } = await setup(null);
    await expect(create(member, '가짜')).rejects.toThrow('null value');
    await expect(db.as(member, insert, [owner, '글쓴이', ...(parent ? [crypto.randomUUID()] : [])])).rejects.toThrow('row-level security');
  });
});

it('다른 회원과 똑같아 보이는 닉네임을 만들 수 없다', async () => {
  const member = await db.member('원래이름');
  await db.member('Tennis_01');
  const rename = (nickname: string | null) => db.as(member, 'update public.users set nickname = $2 where id = $1 returning nickname', [member, nickname]);
  // 폭 없는 글자, 공백, 줄바꿈, 모양이 같은 키릴 문자, 자모로 풀어 쓴 한글
  for (const forged of ['Tennis_01\u200B', 'Tennis_01 ', ' Tennis_01', 'Tennis_01\n', 'T\u0435nnis_01', 'Tennis\u00A001', '가나'.normalize('NFD')]) {
    await expect(rename(forged), JSON.stringify(forged)).rejects.toThrow('users_nickname_chars');
  }
  await expect(rename('tennis_01')).rejects.toThrow('duplicate key');
  expect(await rename('가힣aZ_09')).toEqual([{ nickname: '가힣aZ_09' }]);
  // 비우면 예전 글에 남은 이름을 다른 회원이 가져갈 수 있다.
  await expect(rename(null)).rejects.toThrow('nickname_required');
});
