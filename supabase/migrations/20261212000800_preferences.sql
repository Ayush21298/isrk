-- ISRK portal — portal-wide settings and each member's own preferences.
-- Copyright (c) Ayush Patel. All rights reserved.

-- ---------------------------------------------------------------------------
-- Demo mode
-- The portal can show sample data instead of the organisation's real records,
-- so that people can look around safely. Sample data lives in the pages
-- themselves, never in these tables. Two things are stored here:
--   * portal_settings: whether the Demo switch is shown at all, and whether
--     it starts on or off for members who have not chosen (admins decide);
--   * profiles.demo_pref: each member's own choice (null = follow the default).
-- ---------------------------------------------------------------------------
create table public.portal_settings (
  id           boolean primary key default true check (id),   -- exactly one row
  demo_visible boolean not null default true,
  demo_default boolean not null default true,
  updated_by   uuid references public.profiles (id) on delete set null,
  updated_at   timestamptz not null default now()
);
insert into public.portal_settings default values;

alter table public.portal_settings enable row level security;
revoke all on public.portal_settings from anon, authenticated;
grant select on public.portal_settings to authenticated;
grant all on public.portal_settings to service_role;
create policy portal_settings_read on public.portal_settings for select to authenticated using (true);

-- Any admin changes the Demo settings; the change is logged.
create or replace function public.set_demo_settings(p_visible boolean, p_default boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not app.is_admin() then raise exception 'Only admins can change the Demo settings.'; end if;
  if p_visible is null or p_default is null then raise exception 'Both settings are required.'; end if;
  update public.portal_settings
     set demo_visible = p_visible, demo_default = p_default,
         updated_by = (select auth.uid()), updated_at = now()
   where id;
  perform app.audit('set_demo', 'portal_settings', 'demo',
    'Demo switch ' || case when p_visible then 'shown' else 'hidden' end ||
    ', ' || case when p_default then 'on' else 'off' end || ' by default');
end $$;
revoke execute on function public.set_demo_settings(boolean, boolean) from public, anon;
grant execute on function public.set_demo_settings(boolean, boolean) to authenticated;

-- A member's own choice. They can change it on their own profile only (the
-- existing profiles_update_own policy), and it grants no access to anything.
alter table public.profiles add column demo_pref boolean;
grant select (demo_pref) on public.profiles to authenticated;
grant update (demo_pref) on public.profiles to authenticated;
