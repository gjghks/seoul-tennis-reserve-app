// @vitest-environment node
import { expect, it } from 'vitest';
import { reviewImageUrl, setupTestDb } from './testDb';

const db = setupTestDb();

it('한 회원은 시설마다 후기를 하나만 쓸 수 있다', async () => {
  const [member, other] = [await db.member('회원A'), await db.member('회원B')];
  const write = (user: string, court: string, place: string | null) => db.as(user, `
    insert into public.reviews (user_id, court_id, court_name, district, place_name, rating, content)
    values ($1, $2, '코트', '중구', $3, 5, '열 글자가 넘는 후기입니다')`, [user, court, place]);
  await write(member, 'S1', '테니스장');
  await expect(write(member, 'S2', '테니스장')).rejects.toThrow('reviews_user_facility_unique');
  // 시설 이름을 비우거나 공백을 붙여 피할 수 없다.
  await expect(write(member, 'S2', null)).rejects.toThrow('null value');
  for (const place of ['', ' ', '테니스장 ', ' 테니스장']) {
    await expect(write(member, 'S2', place), JSON.stringify(place)).rejects.toThrow('reviews_place_name_trimmed');
  }
  await write(member, 'S2', '다른 테니스장');
  await write(other, 'S1', '테니스장');
});

const write = (user: string, images: unknown) => db.as<{ id: string }>(user, `
  insert into public.reviews (user_id, court_id, court_name, district, place_name, rating, content, images)
  values ($1, 'S1', '코트', '중구', '테니스장', 5, '열 글자가 넘는 후기입니다', $2) returning id`, [user, images]);

it('본인이 올린 사진을 3장까지 붙일 수 있다', async () => {
  for (const count of [0, 1, 3]) {
    const member = await db.member(`회원${count}`);
    const images = Array.from({ length: count }, (_, i) => reviewImageUrl(member, `176719320000${i}-IMG_${i}.a.webp`));
    const [{ id }] = await write(member, images);
    expect(await db.as(member, 'update public.reviews set images = $2 where id = $1 returning id', [id, images.slice(1)])).toEqual([{ id }]);
  }
});

it('다른 사진은 붙일 수 없다', async () => {
  const [member, other] = [await db.member('회원A'), await db.member('회원B')];
  const mine = reviewImageUrl(member);
  const wrong: [string, unknown[]][] = [
    ['4장', [mine, mine, mine, mine]],
    ['다른 사이트', ['https://a.example/1.webp']],
    ['다른 저장소', [mine.replace(/\/\/[a-z]+\./, '//aaaaaaaaaaaaaaaaaaaa.')]],
    ['점 대신 다른 글자', [mine.replace('.supabase.', 'xsupabase.')]],
    ['http', [mine.replace('https:', 'http:')]],
    ['다른 회원의 사진', [reviewImageUrl(other)]],
    ['다른 보관함', [mine.replace('review-images', 'record-images')]],
    ['폴더 밖', [reviewImageUrl(member, '../x.webp')]],
    ['하위 폴더', [reviewImageUrl(member, '1-a/../../x.webp')]],
    ['주소 뒤에 덧붙임', [`${mine}?x=1`]],
    ['줄바꿈', [`${mine}\nhttps://a.example`]],
    ['한 칸에 두 장', [`${mine} ${mine}`]],
    ['한 칸에 두 장과 빈 칸', [`${mine} ${mine}`, '']],
    ['빈 글자', ['']],
    ['빈 글자와 사진', ['', mine]],
    ['null', [null]],
    ['사진과 null', [mine, null]],
    ['아주 긴 이름', [reviewImageUrl(member, `1-${'a'.repeat(2000)}.webp`)]],
  ];
  for (const [label, images] of wrong) {
    await expect(write(member, images), label).rejects.toThrow('reviews_images_own_uploads');
  }
  const [{ id }] = await write(member, [mine]);
  await expect(db.as(member, 'update public.reviews set images = $2 where id = $1', [id, ['https://a.example/1.webp']])).rejects.toThrow('reviews_images_own_uploads');
});

// Safari는 canvas로 WebP를 만들지 못해 PNG로 올린다. PNG를 빼면 아이폰에서 사진을 올릴 수 없다.
it('사진 보관함은 줄인 사진(WebP나 PNG, 6MB 이하)만 받는다', async () => {
  expect(await db.admin('select id, file_size_limit::int as size, allowed_mime_types as types from storage.buckets order by id')).toEqual([
    { id: 'record-images', size: 6 * 1024 * 1024, types: ['image/webp', 'image/png'] },
    { id: 'review-images', size: 6 * 1024 * 1024, types: ['image/webp', 'image/png'] },
  ]);
});
