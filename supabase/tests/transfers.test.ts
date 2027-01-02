// @vitest-environment node
import { expect, it } from 'vitest';
import { setupTestDb } from './testDb';

const db = setupTestDb();

async function createTransfer() {
  const seller = await db.member('판매자');
  const [{ id: transfer }] = await db.as<{ id: string }>(seller, `
    insert into public.court_transfers (seller_id, play_date, play_time_start, court_name, district, title)
    values ($1, '2027-02-01', '10:00', '코트', '중구', '양도해요') returning id`, [seller]);
  await db.as(seller, `insert into public.transfer_contacts values ($1, 'kakao', 'my-id')`, [transfer]);
  const interest = async (nickname: string) => {
    const user = await db.member(nickname);
    const [{ id }] = await db.as<{ id: string }>(user,
      'insert into public.transfer_interests (transfer_id, buyer_id) values ($1, $2) returning id', [transfer, user]);
    return { user, id };
  };
  const decide = async (id: string, status: string, as = seller) =>
    (await db.as<{ r: unknown }>(as, 'select public.transfer_decide_interest($1, $2, $3) as r', [transfer, id, status]))[0].r;
  const withdraw = async (user: string) =>
    (await db.as<{ r: unknown }>(user, 'select public.transfer_withdraw_interest($1) as r', [transfer]))[0].r;
  const status = async () => (await db.admin<{ status: string }>('select status from public.court_transfers where id = $1', [transfer]))[0].status;
  const contact = (user: string) => db.as(user, 'select contact_info from public.transfer_contacts where transfer_id = $1', [transfer]);
  return { seller, transfer, interest, decide, withdraw, status, contact };
}

it('한 명만 수락할 수 있고, 수락된 사람만 연락처를 본다', async () => {
  const { interest, decide, status, contact } = await createTransfer();
  const [a, b] = [await interest('첫째'), await interest('둘째')];
  expect(await contact(a.user)).toEqual([]);
  expect(await decide(a.id, 'accepted')).toEqual({ buyer_id: a.user, was_accepted: false });
  expect(await status()).toBe('reserved');
  await expect(decide(b.id, 'accepted')).rejects.toThrow('taken');
  // 함수를 거치지 않고 표를 고쳐도 고유 제약이 막는다.
  await expect(db.admin(`update public.transfer_interests set status = 'accepted' where id = $1`, [b.id])).rejects.toThrow('one_accepted');
  expect(await contact(a.user)).toEqual([{ contact_info: 'my-id' }]);
  expect(await contact(b.user)).toEqual([]);
  await expect(db.anon('select * from public.transfer_contacts')).rejects.toThrow('permission denied');
});

it('수락을 취소하면 다시 구할 수 있고 연락처는 닫힌다', async () => {
  const { interest, decide, status, contact } = await createTransfer();
  const [a, b] = [await interest('첫째'), await interest('둘째')];
  await decide(a.id, 'accepted');
  expect(await decide(a.id, 'rejected')).toEqual({ buyer_id: a.user, was_accepted: true });
  expect(await status()).toBe('available');
  expect(await contact(a.user)).toEqual([]);
  await decide(b.id, 'accepted');
  expect(await status()).toBe('reserved');
});

it('수락된 사람이 철회하면 글이 열리고 판매자를 알려준다', async () => {
  const { seller, interest, decide, withdraw, status } = await createTransfer();
  const [a, b] = [await interest('첫째'), await interest('둘째')];
  await decide(a.id, 'accepted');
  expect(await withdraw(b.user)).toBeNull();
  expect(await status()).toBe('reserved');
  expect(await withdraw(a.user)).toBe(seller);
  expect(await status()).toBe('available');
  await expect(withdraw(a.user)).rejects.toThrow('not_found');
});

it('끝난 양도는 수락할 수 없고, 판매자가 아니면 결정할 수 없다', async () => {
  const { seller, transfer, interest, decide } = await createTransfer();
  const a = await interest('첫째');
  await expect(decide(a.id, 'accepted', a.user)).rejects.toThrow('not_found');
  await expect(db.as(a.user, `update public.transfer_interests set status = 'accepted' where id = $1`, [a.id])).rejects.toThrow('permission denied');
  await db.as(seller, `update public.court_transfers set status = 'completed' where id = $1`, [transfer]);
  await expect(decide(a.id, 'accepted')).rejects.toThrow('not_open');
});

it('스스로 수락된 상태로 관심을 표시할 수 없다', async () => {
  const { transfer } = await createTransfer();
  const cheat = await db.member('꼼수');
  await expect(db.as(cheat, `insert into public.transfer_interests (transfer_id, buyer_id, status) values ($1, $2, 'accepted')`, [transfer, cheat]))
    .rejects.toThrow('permission denied');
});

it('판매자가 받은 메시지를 고치거나 직접 수락할 수 없다', async () => {
  const { seller, interest } = await createTransfer();
  const a = await interest('첫째');
  await expect(db.as(seller, `update public.transfer_interests set message = '바꾼 말' where id = $1`, [a.id])).rejects.toThrow('permission denied');
  await expect(db.as(seller, `update public.transfer_interests set status = 'accepted' where id = $1`, [a.id])).rejects.toThrow('permission denied');
});

it('거절한 사람을 다시 결정할 수 없고, 끝난 양도는 수락 취소나 철회로 다시 열리지 않는다', async () => {
  const { seller, transfer, interest, decide, withdraw, status } = await createTransfer();
  const [a, b] = [await interest('첫째'), await interest('둘째')];
  await decide(b.id, 'rejected');
  await expect(decide(b.id, 'accepted')).rejects.toThrow('decided');
  await decide(a.id, 'accepted');
  await db.as(seller, `update public.court_transfers set status = 'completed' where id = $1`, [transfer]);
  await expect(decide(a.id, 'rejected')).rejects.toThrow('not_open');
  expect(await withdraw(a.user)).toBeNull();
  expect(await status()).toBe('completed');
});

it('누구나 읽는 글에 다른 회원을 구매자로 적을 수 없다', async () => {
  const { seller, transfer } = await createTransfer();
  const victim = await db.member('피해자');
  await expect(db.as(seller, 'update public.court_transfers set buyer_id = $2 where id = $1', [transfer, victim])).rejects.toThrow('permission denied');
  // 쓰기 권한이 다시 열려도 제약이 막는다.
  await expect(db.admin('update public.court_transfers set buyer_id = $2 where id = $1', [transfer, victim])).rejects.toThrow('court_transfers_no_public_buyer');
  await expect(db.admin(`update public.court_transfers set buyer_name = '피해자' where id = $1`, [transfer])).rejects.toThrow('court_transfers_no_public_buyer');
});

it('양도 가능한 남의 글에만 관심을 표시할 수 있다', async () => {
  const { seller, transfer, interest } = await createTransfer();
  await expect(db.as(seller, 'insert into public.transfer_interests (transfer_id, buyer_id) values ($1, $2)', [transfer, seller])).rejects.toThrow('row-level security');
  for (const status of ['reserved', 'completed', 'cancelled', 'expired']) {
    await db.admin('update public.court_transfers set status = $2 where id = $1', [transfer, status]);
    await expect(interest(`늦은${status.slice(0, 5)}`), status).rejects.toThrow('row-level security');
  }
});

it('판매자는 진행 중인 양도를 끝내거나 취소할 수만 있고, 상태를 되돌릴 수 없다', async () => {
  const { seller, transfer, interest, decide, status } = await createTransfer();
  const set = (next: string) => db.as(seller, 'update public.court_transfers set status = $2 where id = $1', [transfer, next]);
  await expect(set('reserved')).rejects.toThrow('bad_transition');
  await expect(set('expired')).rejects.toThrow('bad_transition');
  const a = await interest('첫째');
  await decide(a.id, 'accepted');
  await expect(set('available')).rejects.toThrow('bad_transition');
  await set('completed');
  for (const next of ['available', 'reserved', 'cancelled']) await expect(set(next), next).rejects.toThrow('bad_transition');
  expect(await status()).toBe('completed');
  await db.as(seller, `update public.court_transfers set title = '제목만 수정' where id = $1`, [transfer]);
  for (const from of ['available', 'reserved']) {
    await db.admin('update public.court_transfers set status = $2 where id = $1', [transfer, from]);
    await set('cancelled');
    expect(await status()).toBe('cancelled');
  }
  // 기한이 지난 글은 서버가 만료시킨다.
  const other = await db.admin<{ id: string }>(`update public.court_transfers set status = 'available' where id = $1 returning id`, [transfer]);
  await db.service(`update public.court_transfers set status = 'expired' where id = $1`, [other[0].id]);
  expect(await status()).toBe('expired');
});

it('사이트를 거치지 않아도 양도가는 원가를 넘을 수 없다', async () => {
  const seller = await db.member('판매자');
  const add = (original: number, asking: number, free = false) => db.as<{ id: string }>(seller, `
    insert into public.court_transfers (seller_id, play_date, play_time_start, court_name, district, title, original_price, asking_price, is_free)
    values ($1, '2020-02-01', '10:00', '코트', '중구', '양도해요', $2, $3, $4) returning id`, [seller, original, asking, free]);
  await expect(add(10000, 10001)).rejects.toThrow('price_not_above_original');
  await expect(add(0, 5000, true)).rejects.toThrow('price_not_above_original');
  await add(0, 0, true);
  const [{ id }] = await add(10000, 10000);
  const set = (change: string) => db.as(seller, `update public.court_transfers set ${change} where id = $1`, [id]);
  await expect(set('asking_price = 10001')).rejects.toThrow('price_not_above_original');
  await expect(set('original_price = 9999')).rejects.toThrow('price_not_above_original');
  await set('original_price = 9000, asking_price = 8000');
  // 날짜가 지난 글을 마감하는 작업은 그대로 된다.
  await db.admin(`update public.court_transfers set status = 'expired', updated_at = now() where play_date < '2021-01-01' and status in ('available', 'reserved')`);
  expect(await db.admin('select status from public.court_transfers where id = $1', [id])).toEqual([{ status: 'expired' }]);
});
