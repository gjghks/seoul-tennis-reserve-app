-- The public SELECT policies let anyone list both image buckets through the Storage API, including
-- photos attached to private game records. Public URLs of a public bucket do not use RLS, so images
-- keep loading. Owners keep SELECT on their own folder because the Storage API needs it to delete.
begin;

drop policy if exists "Anyone can view record images" on storage.objects;
drop policy if exists "Anyone can view review images" on storage.objects;
drop policy if exists "Users can view their own uploaded images" on storage.objects;

create policy "Users can view their own uploaded images"
  on storage.objects for select
  to authenticated
  using (
    bucket_id in ('record-images', 'review-images')
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

commit;
