-- 후기 사진의 규칙을 DB와 사진 보관함에서도 지킨다.
-- 앱의 검사(app/api/reviews/route.ts)와 사진 주소(lib/imageUtils.ts)를 바꾸면 여기도 함께 바꾼다.
begin;

-- 본인이 이 사이트의 review-images에 올린 사진만, 3장까지.
-- CHECK에서는 배열을 한 칸씩 풀 수 없어 한 줄로 이어 본다. 개수를 맞추므로 한 칸에 여러 주소를 넣을 수 없다.
alter table public.reviews add constraint reviews_images_own_uploads check (
  cardinality(images) = 0
  or (
    cardinality(images) <= 3
    and array_position(images, null) is null
    and char_length(array_to_string(images, ' ')) <= 1500
    and (array_to_string(images, ' ') || ' ') ~ (
      '^(https://fwckcxjfhxadlyxottni\.supabase\.co/storage/v1/object/public/review-images/'
      || user_id::text || '/[0-9]+-[A-Za-z0-9._-]+ ){' || cardinality(images) || '}$'
    )
  )
);

-- 앱은 사진을 1200px WebP로 줄여 올린다. Safari처럼 WebP를 만들지 못하는 브라우저는 PNG로 올린다.
-- 1200x1200 PNG는 압축되지 않아도 5.8MB라 6MB를 넘지 않는다.
update storage.buckets
   set file_size_limit = 6 * 1024 * 1024, allowed_mime_types = array['image/webp', 'image/png']
 where id in ('review-images', 'record-images');

commit;
