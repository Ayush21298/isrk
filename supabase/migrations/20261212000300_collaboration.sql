-- ISRK portal — collaboration: discussions, comments, decisions and voting.
-- Copyright (c) Ayush Patel. All rights reserved.

-- Shared visibility rule for content that has an audience (`min_rank`) and an
-- optional team: the author and admins always see it; everyone else needs the
-- audience level and, for team content, to be on the team.
create or replace function app.can_see(p_min_rank int, p_team uuid, p_author uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select app.my_rank() >= 10 and (
    p_author = (select auth.uid())
    or app.my_rank() >= 90
    or (app.my_rank() >= p_min_rank and (p_team is null or app.in_team(p_team)))
  )
$$;

-- Whoever starts something may not aim it above their own level or at a team
-- they are not on.
create or replace function app.can_post_to(p_min_rank int, p_team uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select app.my_rank() >= 10
     and p_min_rank <= app.my_rank()
     and (p_team is null or app.in_team(p_team) or app.my_rank() >= 60)
$$;

-- ---------------------------------------------------------------------------
-- Discussions
-- ---------------------------------------------------------------------------
create table public.discussions (
  id         uuid primary key default gen_random_uuid(),
  title      text not null check (length(trim(title)) > 0),
  body       text not null default '',
  team_id    uuid references public.teams (id) on delete cascade,
  min_rank   int  not null default 10,
  status     text not null default 'open' check (status in ('open', 'closed')),
  pinned     boolean not null default false,
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.discussions enable row level security;
revoke all on public.discussions from anon, authenticated;
grant select, delete on public.discussions to authenticated;
grant insert (title, body, team_id, min_rank) on public.discussions to authenticated;
grant update (title, body, min_rank, status, pinned) on public.discussions to authenticated;

create policy discussions_read on public.discussions for select to authenticated
  using (app.can_see(min_rank, team_id, created_by));
create policy discussions_add on public.discussions for insert to authenticated
  with check (created_by = (select auth.uid()) and app.can_post_to(min_rank, team_id));
create policy discussions_edit on public.discussions for update to authenticated
  using (created_by = (select auth.uid()) or app.my_rank() >= 60)
  with check (created_by = (select auth.uid()) or app.my_rank() >= 60);
create policy discussions_remove on public.discussions for delete to authenticated
  using (created_by = (select auth.uid()) or app.is_admin());

-- ---------------------------------------------------------------------------
-- Decisions: a recorded decision, or a vote with options and a closing time
-- ---------------------------------------------------------------------------
create table public.decisions (
  id             uuid primary key default gen_random_uuid(),
  title          text not null check (length(trim(title)) > 0),
  body           text not null default '',
  kind           text not null default 'vote' check (kind in ('vote', 'record')),
  options        jsonb not null default '["Yes", "No", "Abstain"]'::jsonb
                 check (jsonb_typeof(options) = 'array' and jsonb_array_length(options) between 2 and 12),
  team_id        uuid references public.teams (id) on delete cascade,
  min_rank       int  not null default 10,
  voter_min_rank int  not null default 10,
  anonymous      boolean not null default false,
  closes_at      timestamptz,
  status         text not null default 'open' check (status in ('open', 'closed', 'cancelled')),
  outcome        text not null default '',
  created_by     uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at     timestamptz not null default now()
);

create table public.votes (
  decision_id  uuid not null references public.decisions (id) on delete cascade,
  voter_id     uuid not null references public.profiles (id) on delete cascade,
  option_index int  not null,
  created_at   timestamptz not null default now(),
  primary key (decision_id, voter_id)
);

alter table public.decisions enable row level security;
alter table public.votes     enable row level security;
-- Votes are never read or written directly: cast_vote() and decision_tally()
-- are the only way in, so anonymous ballots stay anonymous.
revoke all on public.decisions, public.votes from anon, authenticated;
grant select, delete on public.decisions to authenticated;
grant insert (title, body, kind, options, team_id, min_rank, voter_min_rank, anonymous, closes_at, outcome)
  on public.decisions to authenticated;
grant update (title, body, closes_at, outcome) on public.decisions to authenticated;

create policy decisions_read on public.decisions for select to authenticated
  using (app.can_see(min_rank, team_id, created_by));
-- Organisation-wide decisions are opened by Representatives and above; team
-- decisions by anyone on the team.
create policy decisions_add on public.decisions for insert to authenticated with check (
  created_by = (select auth.uid())
  and app.can_post_to(min_rank, team_id)
  and (team_id is not null or app.my_rank() >= 50)
);
create policy decisions_edit on public.decisions for update to authenticated
  using (created_by = (select auth.uid()) or app.is_admin())
  with check (created_by = (select auth.uid()) or app.is_admin());
create policy decisions_remove on public.decisions for delete to authenticated
  using (app.is_admin());

create or replace function public.cast_vote(p_decision uuid, p_option int)
returns void language plpgsql security definer set search_path = '' as $$
declare d public.decisions;
begin
  select * into d from public.decisions where id = p_decision;
  if not found or not app.can_see(d.min_rank, d.team_id, d.created_by) then
    raise exception 'Decision not found.';
  end if;
  if d.kind <> 'vote' then raise exception 'This decision is a record, not a vote.'; end if;
  if d.status <> 'open' or (d.closes_at is not null and d.closes_at <= now()) then
    raise exception 'Voting has closed.';
  end if;
  if app.my_rank() < d.voter_min_rank then
    raise exception 'Your level is not eligible to vote on this.';
  end if;
  if d.team_id is not null and not app.in_team(d.team_id) then
    raise exception 'Only team members can vote on this.';
  end if;
  if p_option < 0 or p_option >= jsonb_array_length(d.options) then
    raise exception 'Unknown option.';
  end if;
  insert into public.votes (decision_id, voter_id, option_index)
  values (p_decision, (select auth.uid()), p_option)
  on conflict (decision_id, voter_id)
  do update set option_index = excluded.option_index, created_at = now();
end $$;

-- Counts per option, the caller's own vote, and (for open ballots) who voted
-- for what.
create or replace function public.decision_tally(p_decision uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare d public.decisions; counts jsonb; ballots jsonb := '[]'::jsonb; mine int;
begin
  select * into d from public.decisions where id = p_decision;
  if not found or not app.can_see(d.min_rank, d.team_id, d.created_by) then
    raise exception 'Decision not found.';
  end if;
  select coalesce(jsonb_agg(coalesce(c.n, 0) order by o.idx), '[]'::jsonb) into counts
  from generate_series(0, jsonb_array_length(d.options) - 1) as o(idx)
  left join (select option_index, count(*)::int as n from public.votes
             where decision_id = p_decision group by option_index) c on c.option_index = o.idx;
  select option_index into mine from public.votes
  where decision_id = p_decision and voter_id = (select auth.uid());
  if not d.anonymous then
    select coalesce(jsonb_agg(jsonb_build_object('name', p.full_name, 'option', v.option_index)
                              order by v.created_at), '[]'::jsonb) into ballots
    from public.votes v join public.profiles p on p.id = v.voter_id
    where v.decision_id = p_decision;
  end if;
  return jsonb_build_object('counts', counts, 'mine', mine, 'ballots', ballots,
    'total', (select count(*) from public.votes where decision_id = p_decision));
end $$;

-- The person who opened a decision (or an admin) closes it and records the
-- outcome, or cancels it.
create or replace function public.close_decision(p_decision uuid, p_outcome text, p_cancel boolean default false)
returns void language plpgsql security definer set search_path = '' as $$
declare d public.decisions;
begin
  select * into d from public.decisions where id = p_decision;
  if not found then raise exception 'Decision not found.'; end if;
  if not (d.created_by = (select auth.uid()) or app.is_admin()) then
    raise exception 'Only the person who opened this decision, or an admin, can close it.';
  end if;
  if d.status <> 'open' then raise exception 'This decision is already closed.'; end if;
  update public.decisions
     set status = case when p_cancel then 'cancelled' else 'closed' end,
         outcome = coalesce(nullif(trim(p_outcome), ''), outcome)
   where id = p_decision;
  perform app.audit(case when p_cancel then 'cancel' else 'close' end, 'decisions', p_decision::text, d.title);
end $$;

revoke execute on function public.cast_vote(uuid, int), public.decision_tally(uuid),
  public.close_decision(uuid, text, boolean) from public, anon;
grant execute on function public.cast_vote(uuid, int), public.decision_tally(uuid),
  public.close_decision(uuid, text, boolean) to authenticated;

create trigger audit_discussions after insert or delete on public.discussions
  for each row execute function app.audit_row();
create trigger audit_decisions after insert or delete on public.decisions
  for each row execute function app.audit_row();
