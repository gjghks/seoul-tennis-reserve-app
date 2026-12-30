-- =============================================================================
-- Move contact details out of the publicly readable post tables (step 1 of 2)
-- =============================================================================
-- court_transfers / match_posts are SELECT USING (true), and RLS filters rows, not columns, so a
-- private value cannot live in them. Contacts move to one-row-per-post tables whose RLS allows only
-- the post owner and a user the owner accepted.
--
-- The old columns are emptied here but kept, so the app version that is still running keeps working.
-- They are dropped by step 2, after the app version that uses the new tables is live.
-- =============================================================================

create table if not exists public.transfer_contacts (
  transfer_id uuid primary key references public.court_transfers(id) on delete cascade,
  contact_type text not null check (contact_type in ('kakao', 'phone')),
  contact_info text not null check (char_length(btrim(contact_info)) between 1 and 100)
);

create table if not exists public.match_post_contacts (
  post_id uuid primary key references public.match_posts(id) on delete cascade,
  contact_type text not null check (contact_type in ('kakao', 'phone')),
  contact_info text not null check (char_length(btrim(contact_info)) between 1 and 100)
);

alter table public.transfer_contacts enable row level security;
alter table public.match_post_contacts enable row level security;

create policy "Seller or accepted buyer can view transfer contact"
  on public.transfer_contacts for select to authenticated
  using (
    exists (
      select 1 from public.court_transfers t
      where t.id = transfer_contacts.transfer_id and t.seller_id = auth.uid()
    )
    or exists (
      select 1 from public.transfer_interests i
      where i.transfer_id = transfer_contacts.transfer_id
        and i.buyer_id = auth.uid()
        and i.status = 'accepted'
    )
  );

create policy "Seller can add transfer contact"
  on public.transfer_contacts for insert to authenticated
  with check (
    exists (
      select 1 from public.court_transfers t
      where t.id = transfer_contacts.transfer_id and t.seller_id = auth.uid()
    )
  );

create policy "Seller can change transfer contact"
  on public.transfer_contacts for update to authenticated
  using (
    exists (
      select 1 from public.court_transfers t
      where t.id = transfer_contacts.transfer_id and t.seller_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.court_transfers t
      where t.id = transfer_contacts.transfer_id and t.seller_id = auth.uid()
    )
  );

create policy "Seller can delete transfer contact"
  on public.transfer_contacts for delete to authenticated
  using (
    exists (
      select 1 from public.court_transfers t
      where t.id = transfer_contacts.transfer_id and t.seller_id = auth.uid()
    )
  );

create policy "Author or accepted applicant can view match contact"
  on public.match_post_contacts for select to authenticated
  using (
    exists (
      select 1 from public.match_posts p
      where p.id = match_post_contacts.post_id and p.author_id = auth.uid()
    )
    or exists (
      select 1 from public.match_applications a
      where a.post_id = match_post_contacts.post_id
        and a.applicant_id = auth.uid()
        and a.status = 'accepted'
    )
  );

create policy "Author can add match contact"
  on public.match_post_contacts for insert to authenticated
  with check (
    exists (
      select 1 from public.match_posts p
      where p.id = match_post_contacts.post_id and p.author_id = auth.uid()
    )
  );

create policy "Author can change match contact"
  on public.match_post_contacts for update to authenticated
  using (
    exists (
      select 1 from public.match_posts p
      where p.id = match_post_contacts.post_id and p.author_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.match_posts p
      where p.id = match_post_contacts.post_id and p.author_id = auth.uid()
    )
  );

create policy "Author can delete match contact"
  on public.match_post_contacts for delete to authenticated
  using (
    exists (
      select 1 from public.match_posts p
      where p.id = match_post_contacts.post_id and p.author_id = auth.uid()
    )
  );

-- Data API grants (new tables get none by default since 2026-10-30). Never grant these to anon.
revoke all on public.transfer_contacts, public.match_post_contacts from anon, public;
grant select, insert, update, delete on public.transfer_contacts to authenticated, service_role;
grant select, insert, update, delete on public.match_post_contacts to authenticated, service_role;

-- ============================================================
-- An applicant / buyer must start as 'pending'. The old policies only checked the user id, so a
-- row could be inserted as already 'accepted', which would unlock the contact.
-- ============================================================
drop policy if exists "Authenticated users can apply" on public.match_applications;
create policy "Authenticated users can apply"
  on public.match_applications for insert to authenticated
  with check (auth.uid() = applicant_id and status = 'pending');

drop policy if exists "Authenticated users can express interest" on public.transfer_interests;
create policy "Authenticated users can express interest"
  on public.transfer_interests for insert to authenticated
  with check (auth.uid() = buyer_id and status = 'pending');

-- ============================================================
-- Move the data, then empty the public columns
-- ============================================================
insert into public.transfer_contacts (transfer_id, contact_type, contact_info)
select id, coalesce(contact_type, 'kakao'), btrim(contact_info)
from public.court_transfers
where nullif(btrim(contact_info), '') is not null
on conflict (transfer_id) do nothing;

insert into public.match_post_contacts (post_id, contact_type, contact_info)
select id, coalesce(contact_type, 'kakao'), btrim(contact_info)
from public.match_posts
where nullif(btrim(contact_info), '') is not null
on conflict (post_id) do nothing;

update public.court_transfers set contact_info = null where contact_info is not null;
update public.match_posts set contact_info = null where contact_info is not null;
