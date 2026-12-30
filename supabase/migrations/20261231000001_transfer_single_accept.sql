-- 양도 하나에는 한 명만 수락한다.
-- 이전에는 여러 명을 수락할 수 있어 모두가 판매자 연락처를 봤고, 수락된 사람은 철회할 수 없었다.
-- 수락하면 글이 'reserved'(예약중)가 되고, 수락된 사람이 철회·탈퇴하거나 판매자가 수락을 취소하면 'available'로 돌아간다.
-- 구매자 이름은 누구나 읽는 court_transfers에 저장하지 않는다. 수락된 사람은 transfer_interests로만 안다.

create unique index if not exists transfer_interests_one_accepted_idx
  on public.transfer_interests(transfer_id) where status = 'accepted';

create or replace function public.transfer_interests_sync_status()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'UPDATE' and new.status = 'accepted' and old.status <> 'accepted' then
    update public.court_transfers set status = 'reserved', updated_at = now()
     where id = new.transfer_id and status = 'available';
  elsif old.status = 'accepted' and (tg_op = 'DELETE' or new.status <> 'accepted') then
    update public.court_transfers set status = 'available', updated_at = now()
     where id = old.transfer_id and status = 'reserved';
  end if;
  return null;
end;
$$;

drop trigger if exists transfer_interests_sync_status on public.transfer_interests;
create trigger transfer_interests_sync_status after update of status or delete on public.transfer_interests
  for each row execute function public.transfer_interests_sync_status();

-- 이전 코드로 이미 수락된 글도 예약중으로 맞춘다.
update public.court_transfers t set status = 'reserved', updated_at = now()
 where t.status = 'available'
   and exists (select 1 from public.transfer_interests i where i.transfer_id = t.id and i.status = 'accepted');

-- 판매자가 수락하거나 거절한다. 이미 수락한 사람을 거절하면 수락 취소다.
-- 오류: not_found, decided, taken, not_open
create or replace function public.transfer_decide_interest(p_transfer uuid, p_interest uuid, p_status text)
returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_transfer public.court_transfers;
  v_interest public.transfer_interests;
begin
  if p_status is null or p_status not in ('accepted', 'rejected') then raise exception 'bad_status'; end if;

  select * into v_transfer from public.court_transfers
   where id = p_transfer and seller_id = auth.uid() for update;
  if not found then raise exception 'not_found'; end if;

  select * into v_interest from public.transfer_interests
   where id = p_interest and transfer_id = p_transfer for update;
  if not found then raise exception 'not_found'; end if;
  if v_interest.status = p_status or v_interest.status = 'rejected' then raise exception 'decided'; end if;

  if p_status = 'accepted' then
    if exists (select 1 from public.transfer_interests where transfer_id = p_transfer and status = 'accepted') then
      raise exception 'taken';
    end if;
    if v_transfer.status <> 'available' then raise exception 'not_open'; end if;
  elsif v_interest.status = 'accepted' and v_transfer.status not in ('available', 'reserved') then
    raise exception 'not_open';
  end if;

  update public.transfer_interests set status = p_status, updated_at = now() where id = p_interest;
  return jsonb_build_object('buyer_id', v_interest.buyer_id, 'was_accepted', v_interest.status = 'accepted');
end;
$$;

-- 구매자가 자기 관심 표시를 철회한다. 이 때문에 글이 다시 열렸으면 알릴 판매자 id를, 아니면 null을 돌려준다.
-- 구매자는 글을 잠글 권한이 없어 security definer로 두고 본인 것만 지운다.
create or replace function public.transfer_withdraw_interest(p_transfer uuid)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_seller uuid;
  v_transfer_status text;
  v_status text;
begin
  -- 수락과 같은 순서(글 → 관심 표시)로 잠근다.
  select seller_id, status into v_seller, v_transfer_status
    from public.court_transfers where id = p_transfer for update;

  delete from public.transfer_interests
   where transfer_id = p_transfer and buyer_id = auth.uid()
  returning status into v_status;
  if not found then raise exception 'not_found'; end if;

  if v_status = 'accepted' and v_transfer_status = 'reserved' then return v_seller; end if;
  return null;
end;
$$;

revoke execute on function public.transfer_interests_sync_status() from public, anon, authenticated;
revoke execute on function public.transfer_decide_interest(uuid, uuid, text) from public, anon;
revoke execute on function public.transfer_withdraw_interest(uuid) from public, anon;
grant execute on function public.transfer_decide_interest(uuid, uuid, text) to authenticated;
grant execute on function public.transfer_withdraw_interest(uuid) to authenticated;
