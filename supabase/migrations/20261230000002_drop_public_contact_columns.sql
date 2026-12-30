-- =============================================================================
-- Move contact details out of the publicly readable post tables (step 2 of 2)
-- =============================================================================
-- Apply only after the app version that reads/writes transfer_contacts and match_post_contacts is
-- live. Sweeps up contacts the previous app version may have written to the old columns since
-- step 1, then drops those columns. After this, do not roll the app back to a version before it:
-- that version writes the dropped columns.
--
-- One DO block, so the lock, the sweep and the drop are a single transaction and no contact can be
-- written between the sweep and the drop.
-- =============================================================================
do $$
begin
  lock table public.court_transfers, public.match_posts in access exclusive mode;

  insert into public.transfer_contacts (transfer_id, contact_type, contact_info)
  select id, coalesce(contact_type, 'kakao'), left(btrim(contact_info), 100)
  from public.court_transfers
  where nullif(btrim(contact_info), '') is not null
  on conflict (transfer_id) do nothing;

  insert into public.match_post_contacts (post_id, contact_type, contact_info)
  select id, coalesce(contact_type, 'kakao'), left(btrim(contact_info), 100)
  from public.match_posts
  where nullif(btrim(contact_info), '') is not null
  on conflict (post_id) do nothing;

  alter table public.court_transfers drop column contact_info, drop column contact_type;
  alter table public.match_posts drop column contact_info, drop column contact_type;
end;
$$;
