-- Tournaments: each organiser action is one transaction. All functions are SECURITY INVOKER,
-- so the creator-only RLS policies still apply. Raised messages are codes mapped by lib/tournament/db.ts.
begin;

-- Participants are often not members, so brackets are readable only by their creator.
-- Shared links are served by the app server after it checks the token.
drop policy if exists "Anyone can view public tournaments or own tournaments" on public.tournaments;
create policy "Creators can view own tournaments" on public.tournaments
  for select using (auth.uid() = creator_id);

drop policy if exists "View tournament participants by tournament visibility" on public.tournament_participants;
create policy "Creators can view tournament participants" on public.tournament_participants
  for select using (exists (
    select 1 from public.tournaments t where t.id = tournament_id and t.creator_id = auth.uid()));

drop policy if exists "View tournament matches by tournament visibility" on public.tournament_matches;
create policy "Creators can view tournament matches" on public.tournament_matches
  for select using (exists (
    select 1 from public.tournaments t where t.id = tournament_id and t.creator_id = auth.uid()));

-- Replaces the whole list. Editing after a draw removes the bracket, unless a result exists.
create or replace function public.tournament_save_participants(
  p_tournament uuid, p_version timestamptz, p_participants jsonb
) returns void language plpgsql security invoker set search_path = '' as $$
declare
  t public.tournaments;
begin
  select * into t from public.tournaments where id = p_tournament and creator_id = auth.uid() for update;
  if not found then raise exception 'not_found'; end if;
  if t.updated_at is distinct from p_version then raise exception 'stale'; end if;
  if t.status in ('completed', 'cancelled') then raise exception 'locked'; end if;
  if exists (select 1 from public.tournament_matches where tournament_id = t.id and status = 'completed') then
    raise exception 'has_results';
  end if;
  if jsonb_array_length(p_participants) >
     t.max_participants * (case when t.match_type = 'random_doubles' then 2 else 1 end) then
    raise exception 'too_many';
  end if;

  delete from public.tournament_matches where tournament_id = t.id;
  delete from public.tournament_participants where tournament_id = t.id;
  insert into public.tournament_participants (tournament_id, name, partner_name, seed_number, created_at)
  select t.id, e.value->>'name', e.value->>'partner_name', (e.value->>'seed_number')::integer,
         now() + e.ordinality * interval '1 microsecond'
  from jsonb_array_elements(p_participants) with ordinality e;
  update public.tournaments set status = 'draft', updated_at = clock_timestamp() where id = t.id;
end $$;

-- Stores a bracket computed by the app. p_teams replaces the participants (random doubles pairs).
create or replace function public.tournament_draw(
  p_tournament uuid, p_version timestamptz, p_draw_type text, p_matches jsonb, p_teams jsonb default null
) returns void language plpgsql security invoker set search_path = '' as $$
declare
  t public.tournaments;
begin
  select * into t from public.tournaments where id = p_tournament and creator_id = auth.uid() for update;
  if not found then raise exception 'not_found'; end if;
  if t.updated_at is distinct from p_version then raise exception 'stale'; end if;
  if t.status in ('completed', 'cancelled') then raise exception 'locked'; end if;
  if exists (select 1 from public.tournament_matches where tournament_id = t.id and status = 'completed') then
    raise exception 'has_results';
  end if;

  delete from public.tournament_matches where tournament_id = t.id;
  if p_teams is not null then
    delete from public.tournament_participants where tournament_id = t.id;
    insert into public.tournament_participants (id, tournament_id, name, partner_name, created_at)
    select (e.value->>'id')::uuid, t.id, e.value->>'name', e.value->>'partner_name',
           now() + e.ordinality * interval '1 microsecond'
    from jsonb_array_elements(p_teams) with ordinality e;
  end if;

  insert into public.tournament_matches
    (id, tournament_id, round, match_number, participant1_id, participant2_id, winner_id, status, next_match_id, court_number)
  select m.id, t.id, m.round, m.match_number, m.participant1_id, m.participant2_id, m.winner_id, m.status,
         m.next_match_id, m.court_number
  from jsonb_to_recordset(p_matches) as m(
    id uuid, round integer, match_number integer, participant1_id uuid, participant2_id uuid,
    winner_id uuid, status text, next_match_id uuid, court_number integer);

  update public.tournaments
  set status = 'in_progress', draw_type = p_draw_type, updated_at = clock_timestamp()
  where id = t.id;
end $$;

-- Saves, corrects or (p_winner null) clears one result, moves the winner on, and clears later results
-- that depended on the old winner. p_seen_* is what the organiser's screen showed.
create or replace function public.tournament_record_result(
  p_tournament uuid, p_match uuid, p_winner uuid, p_score jsonb,
  p_seen_winner uuid, p_seen_p1 uuid, p_seen_p2 uuid, p_confirm boolean default false
) returns void language plpgsql security invoker set search_path = '' as $$
declare
  t public.tournaments;
  m public.tournament_matches;
  cur public.tournament_matches;
  nxt public.tournament_matches;
  advancing uuid := p_winner;
  cleared integer := 0;
begin
  select * into t from public.tournaments where id = p_tournament and creator_id = auth.uid() for update;
  if not found then raise exception 'not_found'; end if;
  if t.status not in ('in_progress', 'completed') then raise exception 'locked'; end if;
  select * into m from public.tournament_matches where id = p_match and tournament_id = t.id;
  if not found then raise exception 'stale'; end if;
  if (m.winner_id, m.participant1_id, m.participant2_id)
     is distinct from (p_seen_winner, p_seen_p1, p_seen_p2) then raise exception 'stale'; end if;
  if m.status = 'bye' or m.participant1_id is null or m.participant2_id is null then
    raise exception 'not_ready';
  end if;
  if p_winner is not null and p_winner not in (m.participant1_id, m.participant2_id) then
    raise exception 'bad_winner';
  end if;

  update public.tournament_matches
  set winner_id = p_winner,
      score = case when p_winner is null then null else p_score end,
      status = case when p_winner is null then 'pending' else 'completed' end,
      completed_at = case when p_winner is null then null else now() end
  where id = m.id;

  if m.winner_id is distinct from p_winner then
    cur := m;
    while cur.next_match_id is not null loop
      select * into nxt from public.tournament_matches where id = cur.next_match_id;
      update public.tournament_matches
      set participant1_id = case when cur.match_number % 2 = 1 then advancing else participant1_id end,
          participant2_id = case when cur.match_number % 2 = 0 then advancing else participant2_id end,
          winner_id = null, score = null, status = 'pending', completed_at = null
      where id = nxt.id;
      exit when nxt.status <> 'completed';
      cleared := cleared + 1;
      advancing := null;
      cur := nxt;
    end loop;
    if cleared > 0 and not p_confirm then raise exception 'downstream:%', cleared; end if;
  end if;

  update public.tournaments
  set status = case when exists (
        select 1 from public.tournament_matches where tournament_id = t.id and status not in ('completed', 'bye')
      ) then 'in_progress' else 'completed' end,
      updated_at = clock_timestamp()
  where id = t.id;
end $$;

revoke execute on function public.tournament_save_participants(uuid, timestamptz, jsonb) from public, anon;
revoke execute on function public.tournament_draw(uuid, timestamptz, text, jsonb, jsonb) from public, anon;
revoke execute on function public.tournament_record_result(uuid, uuid, uuid, jsonb, uuid, uuid, uuid, boolean) from public, anon;
grant execute on function public.tournament_save_participants(uuid, timestamptz, jsonb) to authenticated;
grant execute on function public.tournament_draw(uuid, timestamptz, text, jsonb, jsonb) to authenticated;
grant execute on function public.tournament_record_result(uuid, uuid, uuid, jsonb, uuid, uuid, uuid, boolean) to authenticated;

commit;
