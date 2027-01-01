// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { setupTestDb } from './testDb';

const db = setupTestDb();

async function createPost(max: number) {
  const author = await db.member('글쓴이');
  const [{ id: post }] = await db.as<{ id: string }>(author, `
    insert into public.match_posts (author_id, play_date, play_time_start, court_name, district, match_type, title, max_participants)
    values ($1, '2999-02-01', '10:00', '코트', '중구', 'singles', '같이 쳐요', $2) returning id`, [author, max]);
  const apply = async (nickname: string) => {
    const user = await db.member(nickname);
    const [{ id }] = await db.as<{ id: string }>(user,
      'insert into public.match_applications (post_id, applicant_id) values ($1, $2) returning id', [post, user]);
    return { user, id };
  };
  const decide = (application: string, status: string, as = author) =>
    db.as(as, 'select public.match_decide_application($1, $2, $3)', [post, application, status]);
  const withdraw = (user: string) => db.as<{ notify: string | null }>(user, 'select public.match_withdraw_application($1) as notify', [post]);
  const state = async () => (await db.admin('select status, accepted_count, auto_closed from public.match_posts where id = $1', [post]))[0];
  return { author, post, apply, decide, withdraw, state };
}

describe('매칭 정원', () => {
  it('정원이 차면 마감되고 더 수락할 수 없다', async () => {
    const { apply, decide, state } = await createPost(1);
    const [first, second] = [await apply('첫째'), await apply('둘째')];
    await decide(first.id, 'accepted');
    expect(await state()).toEqual({ status: 'closed', accepted_count: 1, auto_closed: true });
    await expect(decide(second.id, 'accepted')).rejects.toThrow('full');
    await expect(decide(first.id, 'rejected')).rejects.toThrow('decided');
  });

  it('수락된 사람이 취소하면 자동으로 마감된 글만 다시 열린다', async () => {
    const auto = await createPost(1);
    const a = await auto.apply('첫째');
    await auto.decide(a.id, 'accepted');
    await auto.withdraw(a.user);
    expect(await auto.state()).toEqual({ status: 'open', accepted_count: 0, auto_closed: false });
  });

  it('작성자가 직접 마감한 글은 거절이나 취소로 열리지 않는다', async () => {
    const { author, post, apply, decide, withdraw, state } = await createPost(2);
    const [a, b] = [await apply('첫째'), await apply('둘째')];
    await decide(a.id, 'accepted');
    await db.as(author, `update public.match_posts set status = 'closed' where id = $1`, [post]);
    await decide(b.id, 'rejected');
    await withdraw(a.user);
    expect(await state()).toEqual({ status: 'closed', accepted_count: 0, auto_closed: false });
  });

  it('앞으로 할 경기에서 수락된 사람이 빠질 때만 알릴 작성자를 돌려준다', async () => {
    const { author, post, apply, decide, withdraw } = await createPost(3);
    const [accepted, pending, rejected] = [await apply('수락'), await apply('대기'), await apply('거절')];
    await decide(accepted.id, 'accepted');
    await decide(rejected.id, 'rejected');
    expect(await withdraw(pending.user)).toEqual([{ notify: null }]);
    expect(await withdraw(rejected.user)).toEqual([{ notify: null }]);
    expect(await withdraw(accepted.user)).toEqual([{ notify: author }]);
    await expect(withdraw(accepted.user)).rejects.toThrow('not_found'); // 두 번 눌러도 알림은 한 번

    for (const [name, change] of [
      ['취소글', `status = 'cancelled'`],
      ['완료글', `status = 'completed'`],
      ['어제글', `status = 'closed', play_date = (now() at time zone 'Asia/Seoul')::date - 1`],
      ['시작글', `status = 'closed', play_date = (now() at time zone 'Asia/Seoul')::date, play_time_start = '00:00:00'`],
    ]) {
      await db.admin(`update public.match_posts set status = 'open', play_date = '2999-02-01', play_time_start = '10:00' where id = $1`, [post]);
      const late = await apply(name);
      await decide(late.id, 'accepted');
      await db.admin(`update public.match_posts set ${change} where id = $1`, [post]);
      expect(await withdraw(late.user), name).toEqual([{ notify: null }]);
    }
    await db.admin(`update public.match_posts set status = 'open', play_date = (now() at time zone 'Asia/Seoul')::date, play_time_start = '23:59:30' where id = $1`, [post]);
    const today = await apply('오늘');
    await decide(today.id, 'accepted');
    expect(await withdraw(today.user)).toEqual([{ notify: author }]);
  });

  it('찬 글을 다시 열거나 수락한 인원보다 정원을 줄일 수 없다', async () => {
    const { author, post, apply, decide } = await createPost(2);
    for (const name of ['첫째', '둘째']) await decide((await apply(name)).id, 'accepted');
    await expect(db.as(author, `update public.match_posts set status = 'open' where id = $1`, [post])).rejects.toThrow('full');
    await expect(db.as(author, 'update public.match_posts set max_participants = 1 where id = $1', [post])).rejects.toThrow('too_small');
  });

  it('작성자만 결정할 수 있고, 신청하지 않은 사람은 취소할 수 없다', async () => {
    const { apply, decide, withdraw } = await createPost(1);
    const a = await apply('첫째');
    const stranger = await db.member('구경꾼');
    await expect(decide(a.id, 'accepted', stranger)).rejects.toThrow('not_found');
    await expect(decide(a.id, 'accepted', a.user)).rejects.toThrow('not_found');
    await expect(withdraw(stranger)).rejects.toThrow('not_found');
  });

  it('신청자가 표를 직접 고치거나 지워 정원을 어긋나게 할 수 없다', async () => {
    const { apply, decide, withdraw, state } = await createPost(1);
    const a = await apply('첫째');
    await decide(a.id, 'accepted');
    expect(await db.as(a.user, 'delete from public.match_applications where id = $1 returning id', [a.id])).toEqual([]);
    for (const status of ['pending', 'withdrawn']) {
      await expect(db.as(a.user, 'update public.match_applications set status = $2 where id = $1', [a.id, status])).rejects.toThrow('permission denied');
    }
    expect(await state()).toMatchObject({ status: 'closed', accepted_count: 1 });
    await withdraw(a.user); // 정해진 방법으로는 취소되고, 다시 신청할 수도 있다.
    expect(await state()).toMatchObject({ status: 'open', accepted_count: 0 });
  });

  it('작성자도 정해진 방법으로만 수락할 수 있어 정원을 넘길 수 없다', async () => {
    const { author, post, apply, decide, state } = await createPost(1);
    const [a, b] = [await apply('첫째'), await apply('둘째')];
    await decide(a.id, 'accepted');
    await expect(db.as(author, `update public.match_applications set status = 'accepted' where id = $1`, [b.id])).rejects.toThrow('permission denied');
    await expect(db.as(author, 'update public.match_posts set accepted_count = 0 where id = $1', [post])).rejects.toThrow('permission denied');
    expect(await state()).toMatchObject({ status: 'closed', accepted_count: 1 });
  });

  it('모집 중인 남의 글에만 신청할 수 있다', async () => {
    const { author, post, apply } = await createPost(1);
    await expect(db.as(author, 'insert into public.match_applications (post_id, applicant_id) values ($1, $2)', [post, author])).rejects.toThrow('row-level security');
    for (const status of ['closed', 'completed', 'cancelled']) {
      await db.admin('update public.match_posts set status = $2 where id = $1', [post, status]);
      await expect(apply(`늦은${status.slice(0, 5)}`), status).rejects.toThrow('row-level security');
    }
  });

  it('취소한 글에서는 수락할 수 없다', async () => {
    const { author, post, apply, decide } = await createPost(1);
    const a = await apply('첫째');
    await db.as(author, `update public.match_posts set status = 'cancelled' where id = $1`, [post]);
    await expect(decide(a.id, 'accepted')).rejects.toThrow('not_open');
  });
});

describe('매칭 연락처', () => {
  it('작성자와 수락된 신청자만 보고, 신청자가 스스로 수락할 수 없다', async () => {
    const { author, post, apply, decide } = await createPost(2);
    await db.as(author, `insert into public.match_post_contacts values ($1, 'kakao', 'my-id')`, [post]);
    const [a, b] = [await apply('첫째'), await apply('둘째')];
    const read = (user: string) => db.as(user, 'select contact_info from public.match_post_contacts where post_id = $1', [post]);
    expect(await read(author)).toHaveLength(1);
    expect(await read(a.user)).toEqual([]);

    await expect(db.as(a.user, `update public.match_applications set status = 'accepted' where id = $1`, [a.id])).rejects.toThrow('permission denied');
    const cheat = await db.member('꼼수');
    await expect(db.as(cheat, `insert into public.match_applications (post_id, applicant_id, status) values ($1, $2, 'accepted')`, [post, cheat]))
      .rejects.toThrow('permission denied');

    await decide(a.id, 'accepted');
    expect(await read(a.user)).toEqual([{ contact_info: 'my-id' }]);
    expect(await read(b.user)).toEqual([]);
    await expect(db.anon('select * from public.match_post_contacts')).rejects.toThrow('permission denied');
  });
});
