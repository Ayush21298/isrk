-- ISRK portal — core: levels, member profiles, permission helpers, audit log.
-- Copyright (c) Ayush Patel. All rights reserved.
--
-- Conventions used by every migration in this folder
--   * Tables live in `public` and are reached through the Supabase REST API.
--     Row Level Security is on for all of them; nothing is readable or
--     writable unless a policy below says so.
--   * Table privileges are granted column by column, so protected columns
--     (level, status, request links...) can only change through the
--     `security definer` functions in `public`, which check the caller.
--   * Helper functions used inside policies live in the `app` schema, which
--     the REST API does not expose.

create schema if not exists app;
grant usage on schema app to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Levels
-- ---------------------------------------------------------------------------
create table public.levels (
  key         text primary key,
  label       text not null,
  rank        int  not null unique,
  description text not null default ''
);

insert into public.levels (key, label, rank, description) values
  ('superadmin',          'Superadmin',          100, 'Full control of the portal, including who is an admin.'),
  ('admin',               'Admin',                90, 'Manages members, the org chart and the approval registry.'),
  ('president',           'President',            80, 'Leads the organisation; final approver on most approval lines.'),
  ('vice_president',      'Vice President',       70, 'Deputises for the President; approver on approval lines.'),
  ('executive_secretary', 'Executive Secretary',  60, 'Runs day-to-day operations; first approver on most approval lines.'),
  ('representative',      'Representative',       50, 'University and regional representatives.'),
  ('embassy',             'Embassy',              40, 'Embassy of India liaison, in an advisory capacity.'),
  ('member',              'Everyone',             10, 'Every approved member of the network.');

create or replace function app.rank_of(p_level text)
returns int language sql immutable set search_path = '' as $$
  select case p_level
    when 'superadmin' then 100 when 'admin' then 90 when 'president' then 80
    when 'vice_president' then 70 when 'executive_secretary' then 60
    when 'representative' then 50 when 'embassy' then 40 when 'member' then 10
    else 0 end
$$;

-- ---------------------------------------------------------------------------
-- Member profiles (one per login)
-- ---------------------------------------------------------------------------
create table public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  email       text not null,
  full_name   text not null default '',
  affiliation text not null default '',
  city        text not null default '',
  bio         text not null default '',
  level       text not null default 'member' references public.levels (key),
  is_owner    boolean not null default false,
  status      text not null default 'pending' check (status in ('pending', 'active', 'suspended')),
  created_at  timestamptz not null default now()
);
create unique index profiles_single_owner on public.profiles (is_owner) where is_owner;

-- Permission helpers. They run as the table owner so that policies on
-- `profiles` can call them without recursing into themselves.
create or replace function app.my_rank()
returns int language sql stable security definer set search_path = '' as $$
  select coalesce((
    select app.rank_of(p.level) from public.profiles p
    where p.id = (select auth.uid()) and p.status = 'active'), 0)
$$;

create or replace function app.my_level()
returns text language sql stable security definer set search_path = '' as $$
  select p.level from public.profiles p
  where p.id = (select auth.uid()) and p.status = 'active'
$$;

create or replace function app.is_admin()
returns boolean language sql stable set search_path = '' as $$ select app.my_rank() >= 90 $$;

create or replace function app.is_superadmin()
returns boolean language sql stable set search_path = '' as $$ select app.my_rank() >= 100 $$;

create or replace function app.is_owner()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p
                 where p.id = (select auth.uid()) and p.is_owner and p.status = 'active')
$$;

-- A profile row is created automatically for every new login. New members
-- start as "pending" at the Everyone level until an admin approves them.
create or replace function app.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, email, full_name, affiliation, city)
  values (new.id, coalesce(new.email, ''),
          coalesce(new.raw_user_meta_data ->> 'full_name', ''),
          coalesce(new.raw_user_meta_data ->> 'affiliation', ''),
          coalesce(new.raw_user_meta_data ->> 'city', ''))
  on conflict (id) do nothing;
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function app.handle_new_user();

alter table public.levels   enable row level security;
alter table public.profiles enable row level security;

revoke all on public.levels, public.profiles from anon, authenticated;
grant select on public.levels to anon, authenticated;
-- The email column is deliberately not readable through the API; admins get
-- it from admin_members() below.
grant select (id, full_name, affiliation, city, bio, level, is_owner, status, created_at)
  on public.profiles to authenticated;
grant update (full_name, affiliation, city, bio) on public.profiles to authenticated;

create policy levels_read on public.levels for select using (true);

create policy profiles_read on public.profiles for select to authenticated using (
  id = (select auth.uid())
  or (app.my_rank() >= 10 and status = 'active')
  or app.is_admin()
);
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- Audit log (admins only; written by triggers and functions)
-- ---------------------------------------------------------------------------
create table public.audit_log (
  id        bigint generated always as identity primary key,
  at        timestamptz not null default now(),
  actor     uuid references public.profiles (id) on delete set null,
  action    text not null,
  entity    text not null,
  entity_id text,
  summary   text not null default ''
);
create index audit_log_at on public.audit_log (at desc);

alter table public.audit_log enable row level security;
revoke all on public.audit_log from anon, authenticated;
grant select on public.audit_log to authenticated;
create policy audit_read on public.audit_log for select to authenticated using (app.is_admin());

create or replace function app.audit(p_action text, p_entity text, p_entity_id text, p_summary text)
returns void language sql security definer set search_path = '' as $$
  insert into public.audit_log (actor, action, entity, entity_id, summary)
  values ((select auth.uid()), p_action, p_entity, p_entity_id, left(coalesce(p_summary, ''), 240))
$$;

-- Generic row trigger: records who created, changed or removed a record.
create or replace function app.audit_row()
returns trigger language plpgsql security definer set search_path = '' as $$
declare r jsonb;
begin
  if tg_op = 'DELETE' then r := to_jsonb(old); else r := to_jsonb(new); end if;
  perform app.audit(lower(tg_op), tg_table_name, r ->> 'id',
                    coalesce(r ->> 'title', r ->> 'name', r ->> 'full_name', ''));
  return null;
end $$;

-- ---------------------------------------------------------------------------
-- Member administration
-- ---------------------------------------------------------------------------
-- Who may change a level:
--   owner       -> anything, including granting or removing Superadmin
--   superadmin  -> Admin and every level below it
--   admin       -> every level below Admin
-- Nobody can change their own level, and the owner's level is fixed.
create or replace function public.set_member_level(p_member uuid, p_level text)
returns void language plpgsql security definer set search_path = '' as $$
declare t public.profiles; involves int;
begin
  if not app.is_admin() then raise exception 'Only admins can change levels.'; end if;
  if app.rank_of(p_level) = 0 then raise exception 'Unknown level.'; end if;
  select * into t from public.profiles where id = p_member;
  if not found then raise exception 'Member not found.'; end if;
  if t.is_owner then raise exception 'The owner''s level cannot be changed.'; end if;
  if t.id = (select auth.uid()) then raise exception 'You cannot change your own level.'; end if;

  involves := greatest(app.rank_of(t.level), app.rank_of(p_level));
  if involves >= 100 and not app.is_owner() then
    raise exception 'Only the owner can grant or remove Superadmin.';
  elsif involves >= 90 and not app.is_superadmin() then
    raise exception 'Only a superadmin can grant or remove Admin.';
  end if;

  update public.profiles set level = p_level where id = p_member;
  perform app.audit('set_level', 'profiles', p_member::text, t.full_name || ' -> ' || p_level);
end $$;

-- Approve, suspend or re-activate a member.
create or replace function public.set_member_status(p_member uuid, p_status text)
returns void language plpgsql security definer set search_path = '' as $$
declare t public.profiles;
begin
  if not app.is_admin() then raise exception 'Only admins can approve or suspend members.'; end if;
  if p_status not in ('pending', 'active', 'suspended') then raise exception 'Unknown status.'; end if;
  select * into t from public.profiles where id = p_member;
  if not found then raise exception 'Member not found.'; end if;
  if t.is_owner then raise exception 'The owner cannot be suspended.'; end if;
  if t.id = (select auth.uid()) then raise exception 'You cannot change your own status.'; end if;
  if app.rank_of(t.level) >= 90 and not app.is_superadmin() then
    raise exception 'Only a superadmin can change an admin''s status.';
  end if;
  if app.rank_of(t.level) >= 100 and not app.is_owner() then
    raise exception 'Only the owner can change a superadmin''s status.';
  end if;
  update public.profiles set status = p_status where id = p_member;
  perform app.audit('set_status', 'profiles', p_member::text, t.full_name || ' -> ' || p_status);
end $$;

-- Member list with email addresses, for the admin console only.
create or replace function public.admin_members()
returns table (id uuid, email text, full_name text, affiliation text, city text,
               level text, is_owner boolean, status text, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not app.is_admin() then raise exception 'Only admins can list member emails.'; end if;
  return query
    select p.id, p.email, p.full_name, p.affiliation, p.city, p.level, p.is_owner, p.status, p.created_at
    from public.profiles p order by p.created_at;
end $$;

revoke execute on function public.set_member_level(uuid, text), public.set_member_status(uuid, text),
  public.admin_members() from public, anon;
grant execute on function public.set_member_level(uuid, text), public.set_member_status(uuid, text),
  public.admin_members() to authenticated;
