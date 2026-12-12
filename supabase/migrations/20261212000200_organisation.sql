-- ISRK portal — organisation: partner organisations, teams and the org chart.
-- Copyright (c) Ayush Patel. All rights reserved.

-- ---------------------------------------------------------------------------
-- Organisations (universities, associations, partners) that can sit on teams
-- ---------------------------------------------------------------------------
create table public.organisations (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (length(trim(name)) > 0),
  short_name text not null default '',
  kind       text not null default 'university'
             check (kind in ('university', 'association', 'company', 'government', 'partner', 'other')),
  city       text not null default '',
  website    text not null default '',
  notes      text not null default '',
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.organisations enable row level security;
revoke all on public.organisations from anon, authenticated;
grant select, delete on public.organisations to authenticated;
grant insert (name, short_name, kind, city, website, notes) on public.organisations to authenticated;
grant update (name, short_name, kind, city, website, notes) on public.organisations to authenticated;

create policy organisations_read on public.organisations for select to authenticated
  using (app.my_rank() >= 10);
create policy organisations_add on public.organisations for insert to authenticated
  with check (app.my_rank() >= 10 and created_by = (select auth.uid()));
create policy organisations_edit on public.organisations for update to authenticated
  using (created_by = (select auth.uid()) or app.my_rank() >= 60)
  with check (created_by = (select auth.uid()) or app.my_rank() >= 60);
create policy organisations_remove on public.organisations for delete to authenticated
  using (app.is_admin());

-- ---------------------------------------------------------------------------
-- Teams and sub-teams. Any member can start one and choose who is on it:
-- individual members and/or whole organisations.
-- ---------------------------------------------------------------------------
create table public.teams (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (length(trim(name)) > 0),
  purpose    text not null default '',
  parent_id  uuid references public.teams (id) on delete set null,
  is_open    boolean not null default true,
  archived   boolean not null default false,
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.team_members (
  id              uuid primary key default gen_random_uuid(),
  team_id         uuid not null references public.teams (id) on delete cascade,
  profile_id      uuid references public.profiles (id) on delete cascade,
  organisation_id uuid references public.organisations (id) on delete cascade,
  role            text not null default 'member' check (role in ('lead', 'member')),
  added_by        uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at      timestamptz not null default now(),
  check ((profile_id is not null) <> (organisation_id is not null)),
  unique (team_id, profile_id),
  unique (team_id, organisation_id)
);

create or replace function app.in_team(p_team uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.team_members m
                 where m.team_id = p_team and m.profile_id = (select auth.uid()))
$$;

create or replace function app.can_manage_team(p_team uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select app.my_rank() >= 60
      or exists (select 1 from public.teams t
                 where t.id = p_team and t.created_by = (select auth.uid()))
      or exists (select 1 from public.team_members m
                 where m.team_id = p_team and m.profile_id = (select auth.uid()) and m.role = 'lead')
$$;

create or replace function app.team_is_open(p_team uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select t.is_open and not t.archived from public.teams t where t.id = p_team), false)
$$;

-- The person who creates a team leads it.
create or replace function app.team_add_creator()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.created_by is not null then
    insert into public.team_members (team_id, profile_id, role, added_by)
    values (new.id, new.created_by, 'lead', new.created_by)
    on conflict do nothing;
  end if;
  return null;
end $$;
create trigger teams_add_creator after insert on public.teams
  for each row execute function app.team_add_creator();

alter table public.teams        enable row level security;
alter table public.team_members enable row level security;
revoke all on public.teams, public.team_members from anon, authenticated;
grant select, delete on public.teams, public.team_members to authenticated;
grant insert (name, purpose, parent_id, is_open) on public.teams to authenticated;
grant update (name, purpose, parent_id, is_open, archived) on public.teams to authenticated;
grant insert (team_id, profile_id, organisation_id, role) on public.team_members to authenticated;
grant update (role) on public.team_members to authenticated;

create policy teams_read on public.teams for select to authenticated using (app.my_rank() >= 10);
create policy teams_add on public.teams for insert to authenticated
  with check (app.my_rank() >= 10 and created_by = (select auth.uid()));
create policy teams_edit on public.teams for update to authenticated
  using (app.can_manage_team(id)) with check (app.can_manage_team(id));
create policy teams_remove on public.teams for delete to authenticated
  using (created_by = (select auth.uid()) or app.is_admin());

create policy team_members_read on public.team_members for select to authenticated
  using (app.my_rank() >= 10);
-- Team leads add anyone; members may add themselves to an open team.
create policy team_members_add on public.team_members for insert to authenticated with check (
  app.my_rank() >= 10 and (
    app.can_manage_team(team_id)
    or (profile_id = (select auth.uid()) and role = 'member' and app.team_is_open(team_id))
  )
);
create policy team_members_edit on public.team_members for update to authenticated
  using (app.can_manage_team(team_id)) with check (app.can_manage_team(team_id));
create policy team_members_remove on public.team_members for delete to authenticated
  using (app.can_manage_team(team_id) or profile_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- Org chart, in tiers: the Board (President, with the Embassy of India as
-- advisory member), Vice Presidents, Executive Secretaries, and the university
-- and regional representatives, who serve the whole organisation rather than
-- reporting to one office. Each position is held by a member, an organisation
-- or a named person who has no login yet. Admins maintain it.
-- ---------------------------------------------------------------------------
create table public.org_positions (
  id                uuid primary key default gen_random_uuid(),
  title             text not null check (length(trim(title)) > 0),
  tier              text not null default 'board' check (tier in
                    ('board', 'vice_president', 'executive_secretary', 'university_representative', 'regional_representative')),
  holder_profile_id uuid references public.profiles (id) on delete set null,
  holder_org_id     uuid references public.organisations (id) on delete set null,
  holder_name       text not null default '',
  note              text not null default '',
  sort              int  not null default 0,
  created_at        timestamptz not null default now()
);

alter table public.org_positions enable row level security;
revoke all on public.org_positions from anon, authenticated;
grant select, delete on public.org_positions to authenticated;
grant insert (title, tier, holder_profile_id, holder_org_id, holder_name, note, sort)
  on public.org_positions to authenticated;
grant update (title, tier, holder_profile_id, holder_org_id, holder_name, note, sort)
  on public.org_positions to authenticated;

create policy org_positions_read on public.org_positions for select to authenticated
  using (app.my_rank() >= 10);
create policy org_positions_write on public.org_positions for all to authenticated
  using (app.is_admin()) with check (app.is_admin());

create trigger audit_organisations after insert or update or delete on public.organisations
  for each row execute function app.audit_row();
create trigger audit_teams after insert or update or delete on public.teams
  for each row execute function app.audit_row();
create trigger audit_org_positions after insert or update or delete on public.org_positions
  for each row execute function app.audit_row();
