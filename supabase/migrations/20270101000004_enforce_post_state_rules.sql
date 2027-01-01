-- API에만 있던 글 상태 규칙을 Data API로 직접 쓸 때도 지키게 한다.
begin;

-- 1. 모집 중인 남의 글에만 신청하고, 양도 가능한 남의 글에만 관심을 표시한다.
--    경기 날짜가 지난 글은 매일 00:07(KST) 작업이 마감하므로 여기서는 상태만 본다.
drop policy if exists "Authenticated users can apply" on public.match_applications;
create policy "Authenticated users can apply"
  on public.match_applications for insert to authenticated
  with check (
    auth.uid() = applicant_id and status = 'pending'
    and exists (select 1 from public.match_posts p
                 where p.id = match_applications.post_id and p.status = 'open' and p.author_id <> auth.uid())
  );

drop policy if exists "Authenticated users can express interest" on public.transfer_interests;
create policy "Authenticated users can express interest"
  on public.transfer_interests for insert to authenticated
  with check (
    auth.uid() = buyer_id and status = 'pending'
    and exists (select 1 from public.court_transfers t
                 where t.id = transfer_interests.transfer_id and t.status = 'available' and t.seller_id <> auth.uid())
  );

-- 2. 판매자는 진행 중인 양도를 끝내거나 취소할 수만 있다. 예약중과 양도 가능은 수락과 철회로만 바뀐다.
--    수락·철회 함수와 만료 작업은 다른 역할로 실행되므로 여기에 걸리지 않는다.
create or replace function public.court_transfers_guard_status()
returns trigger
language plpgsql
security invoker -- current_user가 실제로 쓰는 역할이어야 한다.
set search_path = ''
as $$
begin
  if current_user = 'authenticated'
     and not (old.status in ('available', 'reserved') and new.status in ('completed', 'cancelled')) then
    raise exception 'bad_transition' using errcode = '42501';
  end if;
  return new;
end;
$$;

revoke execute on function public.court_transfers_guard_status() from public, anon, authenticated;

drop trigger if exists court_transfers_guard_status on public.court_transfers;
create trigger court_transfers_guard_status before update of status on public.court_transfers
  for each row when (new.status is distinct from old.status)
  execute function public.court_transfers_guard_status();

-- 3. 수락 인원을 다시 세는 함수는 다른 DB 함수만 부른다.
revoke execute on function public.update_match_accepted_count(uuid) from public, anon, authenticated;

commit;
