-- ISRK portal — who sees what, read-only observers, and what admins may do.
-- Copyright (c) Ayush Patel. All rights reserved.
--
-- Three controls, all enforced here in the database:
--   1. Embassy accounts are read-only observers. They see what is going on,
--      including team work, but cannot add, change or remove anything except
--      their own profile.
--   2. Section visibility. For each section of the portal the admins choose
--      the lowest level that can open it, and separately whether the Embassy
--      can. A closed section returns nothing, however it is asked for.
--   3. Admin permissions. The superadmin chooses which powers admins have.
--      Superadmins always keep every power.

-- ---------------------------------------------------------------------------
-- 1. Read-only observers
-- ---------------------------------------------------------------------------
create or replace function app.is_observer()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(app.my_level() = 'embassy', false)
$$;

update public.levels
   set description = 'Embassy of India liaison. Read-only: sees what is going on, and changes nothing.'
 where key = 'embassy';

-- Observers see everything that is published to President level or below,
-- whichever team it belongs to. Drafts and admin-only records stay private.
create or replace function app.can_see(p_min_rank int, p_team uuid, p_author uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select app.my_rank() >= 10 and (
    p_author = (select auth.uid())
    or app.my_rank() >= 90
    or (app.my_rank() >= p_min_rank and (p_team is null or app.in_team(p_team)))
    or (app.is_observer() and p_min_rank <= 80)
  )
$$;

create or replace function app.can_see_request(p_steps jsonb, p_author uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select app.my_rank() >= 10 and (
    p_author = (select auth.uid())
    or app.my_rank() >= 60
    or app.is_observer()
    or exists (select 1 from jsonb_array_elements(p_steps) s where s ->> 'level' = app.my_level())
  )
$$;

-- Refuses every change made by an observer, including changes made through
-- the portal's own functions. A profile (name, photo, preferences) is exempt.
create or replace function app.block_observer()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if app.is_observer() then
    raise exception 'This account is read-only: it can look at everything it is shown, but cannot change anything.'
      using errcode = '42501';
  end if;
  return null;
end $$;


-- ---------------------------------------------------------------------------
-- 2. Section visibility
-- ---------------------------------------------------------------------------
create table public.section_access (
  key        text primary key,
  label      text not null,
  sort       int  not null default 0,
  min_rank   int  not null default 10 check (min_rank in (10, 50, 60, 70, 80, 90)),
  embassy    boolean not null default true,
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now()
);
insert into public.section_access (key, label, sort) values
  ('notices', 'Notices', 1),
  ('discussions', 'Discussions', 2),
  ('decisions', 'Decisions & votes', 3),
  ('approvals', 'Approvals', 4),
  ('meetings', 'Meetings & minutes', 5),
  ('forms', 'Forms & surveys', 6),
  ('documents', 'Documents', 7),
  ('calendar', 'Calendar & events', 8),
  ('programs', 'Programs', 9),
  ('milestones', 'Milestones', 10),
  ('finance', 'Finance', 11),
  ('social', 'Social media', 12),
  ('groups', 'Groups', 13),
  ('mous', 'MoUs', 14),
  ('orgchart', 'Org chart', 15),
  ('voc', 'VOC corner', 16);

alter table public.section_access enable row level security;
revoke all on public.section_access from anon, authenticated;
grant select on public.section_access to authenticated;
grant all on public.section_access to service_role;
create policy section_access_read on public.section_access for select to authenticated using (true);

-- Can the signed-in member open this section? Admins always can.
create or replace function app.section_open(p_key text)
returns boolean language sql stable security definer set search_path = '' as $$
  select app.my_rank() >= 90 or coalesce((
    select case when app.is_observer() then s.embassy else app.my_rank() >= s.min_rank end
      from public.section_access s where s.key = p_key), true)
$$;

-- Which section a commented-on record belongs to.
create or replace function app.section_of(p_entity text)
returns text language sql immutable set search_path = '' as $$
  select case p_entity
    when 'discussion' then 'discussions' when 'decision' then 'decisions' when 'request' then 'approvals'
    when 'event' then 'calendar' when 'milestone' then 'milestones' when 'meeting' then 'meetings'
    when 'document' then 'documents' when 'program' then 'programs' else p_entity end
$$;

-- A closing rule on every table of a section. It is added on top of the
-- table's own rules: a row must pass both.
create policy posts_section on public.posts as restrictive for all to authenticated
  using ((select app.section_open('notices')));
create policy discussions_section on public.discussions as restrictive for all to authenticated
  using ((select app.section_open('discussions')));
create policy decisions_section on public.decisions as restrictive for all to authenticated
  using ((select app.section_open('decisions')));
create policy votes_section on public.votes as restrictive for all to authenticated
  using ((select app.section_open('decisions')));
create policy requests_section on public.requests as restrictive for all to authenticated
  using ((select app.section_open('approvals')));
create policy request_actions_section on public.request_actions as restrictive for all to authenticated
  using ((select app.section_open('approvals')));
create policy meetings_section on public.meetings as restrictive for all to authenticated
  using ((select app.section_open('meetings')));
create policy meeting_actions_section on public.meeting_actions as restrictive for all to authenticated
  using ((select app.section_open('meetings')));
create policy forms_section on public.forms as restrictive for all to authenticated
  using ((select app.section_open('forms')));
create policy form_responses_section on public.form_responses as restrictive for all to authenticated
  using ((select app.section_open('forms')));
create policy form_respondents_section on public.form_respondents as restrictive for all to authenticated
  using ((select app.section_open('forms')));
create policy documents_section on public.documents as restrictive for all to authenticated
  using ((select app.section_open('documents')));
create policy document_versions_section on public.document_versions as restrictive for all to authenticated
  using ((select app.section_open('documents')));
create policy events_section on public.events as restrictive for all to authenticated
  using ((select app.section_open('calendar')));
create policy event_rsvps_section on public.event_rsvps as restrictive for all to authenticated
  using ((select app.section_open('calendar')));
create policy programs_section on public.programs as restrictive for all to authenticated
  using ((select app.section_open('programs')));
create policy program_items_section on public.program_items as restrictive for all to authenticated
  using ((select app.section_open('programs')));
create policy program_resources_section on public.program_resources as restrictive for all to authenticated
  using ((select app.section_open('programs')));
create policy milestones_section on public.milestones as restrictive for all to authenticated
  using ((select app.section_open('milestones')));
create policy finance_entries_section on public.finance_entries as restrictive for all to authenticated
  using ((select app.section_open('finance')));
create policy sns_channels_section on public.sns_channels as restrictive for all to authenticated
  using ((select app.section_open('social')));
create policy sns_posts_section on public.sns_posts as restrictive for all to authenticated
  using ((select app.section_open('social')));
create policy groups_section on public.groups as restrictive for all to authenticated
  using ((select app.section_open('groups')));
create policy mous_section on public.mous as restrictive for all to authenticated
  using ((select app.section_open('mous')));
create policy org_positions_section on public.org_positions as restrictive for all to authenticated
  using ((select app.section_open('orgchart')));
create policy voc_items_section on public.voc_items as restrictive for all to authenticated
  using ((select app.section_open('voc')));
create policy voc_support_section on public.voc_support as restrictive for all to authenticated
  using ((select app.section_open('voc')));
create policy comments_section on public.comments as restrictive for all to authenticated
  using (app.section_open(app.section_of(entity)));

-- ---------------------------------------------------------------------------
-- 3. What admins may do (chosen by the superadmin)
-- ---------------------------------------------------------------------------
create table public.admin_powers (
  key        text primary key,
  label      text not null,
  hint       text not null default '',
  sort       int  not null default 0,
  allowed    boolean not null default true,
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now()
);
insert into public.admin_powers (key, label, hint, sort, allowed) values
  ('members',    'Approve, suspend and set levels',  'Approve new members, suspend accounts and change levels below Admin.', 1, true),
  ('org_chart',  'Edit the org chart',               'Add, rename, reassign and remove positions.', 2, true),
  ('visibility', 'Change who sees each section',     'Open or close sections for each level and for the Embassy.', 3, true),
  ('demo',       'Change the Demo settings',         'Show or hide the Demo switch and choose how it starts.', 4, true),
  ('photos',     'Change other members'' photos',    'Replace or remove the photo on another member''s profile.', 5, true),
  ('decisions',  'Close other people''s votes',      'Close or cancel a vote that somebody else opened.', 6, true),
  ('exports',    'Export the organisation''s data',  'Download members, records and the activity log.', 7, true),
  ('override',   'Override an approval step',        'Approve or reject a step that is waiting for another level. Off by default: only superadmins override.', 8, false);

alter table public.admin_powers enable row level security;
revoke all on public.admin_powers from anon, authenticated;
grant select on public.admin_powers to authenticated;
grant all on public.admin_powers to service_role;
create policy admin_powers_read on public.admin_powers for select to authenticated using (app.my_rank() >= 10);

create or replace function app.admin_can(p_key text)
returns boolean language sql stable security definer set search_path = '' as $$
  select app.is_superadmin()
      or (app.is_admin() and coalesce((select a.allowed from public.admin_powers a where a.key = p_key), false))
$$;

create or replace function public.set_admin_power(p_key text, p_allowed boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare a public.admin_powers;
begin
  if not app.is_superadmin() then raise exception 'Only a superadmin can decide what admins may do.'; end if;
  if p_allowed is null then raise exception 'Choose on or off.'; end if;
  select * into a from public.admin_powers where key = p_key;
  if not found then raise exception 'Unknown permission.'; end if;
  update public.admin_powers set allowed = p_allowed, updated_by = (select auth.uid()), updated_at = now() where key = p_key;
  perform app.audit('set_admin_power', 'admin_powers', p_key,
    a.label || ': ' || case when p_allowed then 'admins allowed' else 'superadmins only' end);
end $$;

create or replace function public.set_section_access(p_key text, p_min_rank int, p_embassy boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare s public.section_access;
begin
  if not app.admin_can('visibility') then
    raise exception 'Changing who sees each section is reserved for superadmins.';
  end if;
  if p_min_rank not in (10, 50, 60, 70, 80, 90) or p_embassy is null then raise exception 'Unknown level.'; end if;
  select * into s from public.section_access where key = p_key;
  if not found then raise exception 'Unknown section.'; end if;
  update public.section_access
     set min_rank = p_min_rank, embassy = p_embassy, updated_by = (select auth.uid()), updated_at = now()
   where key = p_key;
  perform app.audit('set_section', 'section_access', p_key,
    s.label || ': ' || coalesce((select l.label from public.levels l where l.rank = p_min_rank and l.key <> 'embassy'), 'level ' || p_min_rank)
    || ' and above, Embassy ' || case when p_embassy then 'shown' else 'hidden' end);
end $$;

revoke execute on function public.set_admin_power(text, boolean), public.set_section_access(text, int, boolean) from public, anon;
grant execute on function public.set_admin_power(text, boolean), public.set_section_access(text, int, boolean) to authenticated;

-- The read-only guard, on every table an observer could otherwise write to.
create trigger discussions_read_only before insert or update or delete on public.discussions
  for each statement execute function app.block_observer();
create trigger decisions_read_only before insert or update or delete on public.decisions
  for each statement execute function app.block_observer();
create trigger votes_read_only before insert or update or delete on public.votes
  for each statement execute function app.block_observer();
create trigger workflows_read_only before insert or update or delete on public.workflows
  for each statement execute function app.block_observer();
create trigger requests_read_only before insert or update or delete on public.requests
  for each statement execute function app.block_observer();
create trigger request_actions_read_only before insert or update or delete on public.request_actions
  for each statement execute function app.block_observer();
create trigger comments_read_only before insert or update or delete on public.comments
  for each statement execute function app.block_observer();
create trigger organisations_read_only before insert or update or delete on public.organisations
  for each statement execute function app.block_observer();
create trigger teams_read_only before insert or update or delete on public.teams
  for each statement execute function app.block_observer();
create trigger team_members_read_only before insert or update or delete on public.team_members
  for each statement execute function app.block_observer();
create trigger org_positions_read_only before insert or update or delete on public.org_positions
  for each statement execute function app.block_observer();
create trigger posts_read_only before insert or update or delete on public.posts
  for each statement execute function app.block_observer();
create trigger mous_read_only before insert or update or delete on public.mous
  for each statement execute function app.block_observer();
create trigger events_read_only before insert or update or delete on public.events
  for each statement execute function app.block_observer();
create trigger event_rsvps_read_only before insert or update or delete on public.event_rsvps
  for each statement execute function app.block_observer();
create trigger milestones_read_only before insert or update or delete on public.milestones
  for each statement execute function app.block_observer();
create trigger finance_entries_read_only before insert or update or delete on public.finance_entries
  for each statement execute function app.block_observer();
create trigger sns_channels_read_only before insert or update or delete on public.sns_channels
  for each statement execute function app.block_observer();
create trigger sns_posts_read_only before insert or update or delete on public.sns_posts
  for each statement execute function app.block_observer();
create trigger groups_read_only before insert or update or delete on public.groups
  for each statement execute function app.block_observer();
create trigger portal_settings_read_only before insert or update or delete on public.portal_settings
  for each statement execute function app.block_observer();
create trigger documents_read_only before insert or update or delete on public.documents
  for each statement execute function app.block_observer();
create trigger document_versions_read_only before insert or update or delete on public.document_versions
  for each statement execute function app.block_observer();
create trigger voc_items_read_only before insert or update or delete on public.voc_items
  for each statement execute function app.block_observer();
create trigger voc_support_read_only before insert or update or delete on public.voc_support
  for each statement execute function app.block_observer();
create trigger programs_read_only before insert or update or delete on public.programs
  for each statement execute function app.block_observer();
create trigger program_items_read_only before insert or update or delete on public.program_items
  for each statement execute function app.block_observer();
create trigger program_resources_read_only before insert or update or delete on public.program_resources
  for each statement execute function app.block_observer();
create trigger forms_read_only before insert or update or delete on public.forms
  for each statement execute function app.block_observer();
create trigger form_responses_read_only before insert or update or delete on public.form_responses
  for each statement execute function app.block_observer();
create trigger form_respondents_read_only before insert or update or delete on public.form_respondents
  for each statement execute function app.block_observer();
create trigger meetings_read_only before insert or update or delete on public.meetings
  for each statement execute function app.block_observer();
create trigger meeting_actions_read_only before insert or update or delete on public.meeting_actions
  for each statement execute function app.block_observer();
create trigger section_access_read_only before insert or update or delete on public.section_access
  for each statement execute function app.block_observer();
create trigger admin_powers_read_only before insert or update or delete on public.admin_powers
  for each statement execute function app.block_observer();

-- ---------------------------------------------------------------------------
-- The existing functions, now checking the admin permissions above
-- ---------------------------------------------------------------------------
-- An admin can never suspend, demote or otherwise change a superadmin: those
-- rules were already here and are unchanged.
create or replace function public.set_member_level(p_member uuid, p_level text)
returns void language plpgsql security definer set search_path = '' as $$
declare t public.profiles; involves int;
begin
  if not app.is_admin() then raise exception 'Only admins can change levels.'; end if;
  if not app.admin_can('members') then raise exception 'Changing levels is reserved for superadmins.'; end if;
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
create or replace function public.set_member_status(p_member uuid, p_status text)
returns void language plpgsql security definer set search_path = '' as $$
declare t public.profiles;
begin
  if not app.is_admin() then raise exception 'Only admins can approve or suspend members.'; end if;
  if not app.admin_can('members') then raise exception 'Approving and suspending members is reserved for superadmins.'; end if;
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
create or replace function public.set_demo_settings(p_visible boolean, p_default boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not app.is_admin() then raise exception 'Only admins can change the Demo settings.'; end if;
  if not app.admin_can('demo') then raise exception 'Changing the Demo settings is reserved for superadmins.'; end if;
  if p_visible is null or p_default is null then raise exception 'Both settings are required.'; end if;
  update public.portal_settings
     set demo_visible = p_visible, demo_default = p_default,
         updated_by = (select auth.uid()), updated_at = now()
   where id;
  perform app.audit('set_demo', 'portal_settings', 'demo',
    'Demo switch ' || case when p_visible then 'shown' else 'hidden' end ||
    ', ' || case when p_default then 'on' else 'off' end || ' by default');
end $$;
create or replace function public.log_export(p_format text, p_sections text[])
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not app.is_admin() then raise exception 'Only admins can export the organisation''s data.'; end if;
  if not app.admin_can('exports') then raise exception 'Exporting data is reserved for superadmins.'; end if;
  if p_format not in ('xlsx', 'csv', 'json', 'print') then raise exception 'Unknown export format.'; end if;
  perform app.audit('export', 'organisation', null,
    upper(p_format) || ': ' || left(array_to_string(coalesce(p_sections, '{}'), ', '), 400));
end $$;
create or replace function public.close_decision(p_decision uuid, p_outcome text, p_cancel boolean default false)
returns void language plpgsql security definer set search_path = '' as $$
declare d public.decisions;
begin
  select * into d from public.decisions where id = p_decision;
  if not found then raise exception 'Decision not found.'; end if;
  if not (d.created_by = (select auth.uid()) or app.admin_can('decisions')) then
    raise exception 'Only the person who opened this decision, or an admin, can close it.';
  end if;
  if d.status <> 'open' then raise exception 'This decision is already closed.'; end if;
  update public.decisions
     set status = case when p_cancel then 'cancelled' else 'closed' end,
         outcome = coalesce(nullif(trim(p_outcome), ''), outcome)
   where id = p_decision;
  perform app.audit(case when p_cancel then 'cancel' else 'close' end, 'decisions', p_decision::text, d.title);
end $$;
-- Only those allowed to override may act on a step that is waiting for another
-- level. Approving your own request stays reserved for superadmins.
create or replace function public.act_on_request(p_request uuid, p_action text, p_note text default '')
returns void language plpgsql security definer set search_path = '' as $$
declare
  r public.requests; me uuid := (select auth.uid()); step jsonb; is_approver boolean; is_override boolean := false;
  last_step boolean;
begin
  select * into r from public.requests where id = p_request for update;
  if not found or not app.can_see_request(r.steps, r.created_by) then raise exception 'Request not found.'; end if;
  if r.status <> 'pending' then raise exception 'This request has already been decided.'; end if;

  if p_action = 'withdraw' then
    if not (r.created_by = me or app.is_admin()) then
      raise exception 'Only the person who raised this request can withdraw it.';
    end if;
    update public.requests set status = 'withdrawn', decided_at = now() where id = p_request;
    insert into public.request_actions (request_id, actor, action, note)
    values (p_request, me, 'withdrawn', coalesce(p_note, ''));
    if r.entity is not null then perform app.set_entity_status(r.entity, r.entity_id, 'draft', null); end if;
    return;
  end if;

  if p_action not in ('approve', 'reject') then raise exception 'Unknown action.'; end if;
  step := r.steps -> r.current_step;
  is_approver := (step ->> 'level') = app.my_level()
              or ((step ->> 'level') = 'admin' and app.is_admin());
  if not is_approver then
    if app.admin_can('override') then is_override := true;
    else raise exception 'This step is waiting for: %', (select label from public.levels where key = step ->> 'level');
    end if;
  end if;
  if r.created_by = me and not app.is_superadmin() then
    raise exception 'You cannot approve your own request.';
  end if;

  if p_action = 'reject' then
    update public.requests set status = 'rejected', decided_at = now() where id = p_request;
    insert into public.request_actions (request_id, step_label, actor, action, override, note)
    values (p_request, coalesce(step ->> 'label', ''), me, 'rejected', is_override, coalesce(p_note, ''));
    if r.entity is not null then perform app.set_entity_status(r.entity, r.entity_id, 'rejected', p_request); end if;
    perform app.audit('rejected', 'requests', p_request::text, r.title);
    return;
  end if;

  last_step := r.current_step + 1 >= jsonb_array_length(r.steps);
  insert into public.request_actions (request_id, step_label, actor, action, override, note)
  values (p_request, coalesce(step ->> 'label', ''), me, 'approved', is_override, coalesce(p_note, ''));
  if last_step then
    update public.requests set status = 'approved', current_step = r.current_step + 1, decided_at = now()
     where id = p_request;
    if r.entity is not null then
      perform app.set_entity_status(r.entity, r.entity_id, app.approved_status(r.entity), p_request);
    end if;
    perform app.audit('approved', 'requests', p_request::text, r.title);
  else
    update public.requests set current_step = r.current_step + 1 where id = p_request;
  end if;
end $$;

-- The org chart: admins need the "org_chart" permission to change it.
create policy org_positions_power_add on public.org_positions as restrictive for insert to authenticated
  with check ((select app.admin_can('org_chart')));
create policy org_positions_power_edit on public.org_positions as restrictive for update to authenticated
  using ((select app.admin_can('org_chart')));
create policy org_positions_power_remove on public.org_positions as restrictive for delete to authenticated
  using ((select app.admin_can('org_chart')));

-- Photos: your own always; somebody else's needs the "photos" permission, and
-- a superadmin's photo can be changed only by a superadmin.
create or replace function app.can_manage_photo(p_member uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select app.my_rank() >= 10 and (
    p_member = (select auth.uid())
    or (app.admin_can('photos') and (app.is_superadmin() or not exists (
          select 1 from public.profiles p where p.id = p_member and app.rank_of(p.level) >= 100)))
  )
$$;
create or replace function app.photo_member(p_name text)
returns uuid language sql immutable set search_path = '' as $$
  select case when p_name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$'
              then left(p_name, 36)::uuid end
$$;

drop policy avatars_add on storage.objects;
drop policy avatars_change on storage.objects;
drop policy avatars_remove on storage.objects;
create policy avatars_add on storage.objects for insert to authenticated with check (
  bucket_id = 'avatars' and app.can_manage_photo(app.photo_member(name)));
create policy avatars_change on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and app.can_manage_photo(app.photo_member(name)))
  with check (bucket_id = 'avatars' and app.can_manage_photo(app.photo_member(name)));
create policy avatars_remove on storage.objects for delete to authenticated using (
  bucket_id = 'avatars' and app.can_manage_photo(app.photo_member(name)));

create or replace function public.set_member_photo(p_member uuid, p_has_photo boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare t public.profiles; me uuid := (select auth.uid());
begin
  if app.my_rank() < 10 then raise exception 'Only approved members can do this.'; end if;
  select * into t from public.profiles where id = p_member;
  if not found then raise exception 'Member not found.'; end if;
  if not app.can_manage_photo(p_member) then
    raise exception 'You cannot change this member''s photo.';
  end if;
  update public.profiles set photo_at = case when p_has_photo then now() else null end where id = p_member;
  if p_member <> me then
    perform app.audit(case when p_has_photo then 'set_photo' else 'remove_photo' end, 'profiles', p_member::text, t.full_name);
  end if;
end $$;
