-- ISRK portal — meetings: agenda, minutes and action items.
-- Copyright (c) Ayush Patel. All rights reserved.
--
-- A meeting record starts as a draft that only the people writing it (and the
-- leadership) can see. Once published it follows the usual audience and team
-- rule. Action items carry an owner and a deadline.

create table public.meetings (
  id          uuid primary key default gen_random_uuid(),
  title       text not null check (length(trim(title)) > 0),
  kind        text not null default 'general' check (kind in ('general', 'board', 'team', 'committee', 'agm', 'other')),
  held_at     timestamptz not null default now(),
  location    text not null default '',
  chair_id    uuid references public.profiles (id) on delete set null,
  recorder_id uuid references public.profiles (id) on delete set null,
  attendees   uuid[] not null default '{}',
  guests      text not null default '',
  apologies   text not null default '',
  agenda      text not null default '',
  minutes     text not null default '',
  decisions   text not null default '',
  status      text not null default 'draft' check (status in ('draft', 'published')),
  event_id    uuid references public.events (id) on delete set null,
  team_id     uuid references public.teams (id) on delete cascade,
  min_rank    int  not null default 10,
  created_by  uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index meetings_held_at on public.meetings (held_at desc);

create table public.meeting_actions (
  id         uuid primary key default gen_random_uuid(),
  meeting_id uuid not null references public.meetings (id) on delete cascade,
  title      text not null check (length(trim(title)) > 0),
  owner_id   uuid references public.profiles (id) on delete set null,
  due_on     date,
  status     text not null default 'open' check (status in ('open', 'done')),
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index meeting_actions_meeting on public.meeting_actions (meeting_id);

create or replace function app.can_see_meeting(p_meeting uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.meetings m where m.id = p_meeting
    and app.can_see(m.min_rank, m.team_id, m.created_by)
    and (m.status = 'published' or m.created_by = (select auth.uid()) or m.recorder_id = (select auth.uid())
         or m.chair_id = (select auth.uid()) or app.my_rank() >= 60))
$$;
create or replace function app.can_edit_meeting(p_meeting uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select app.my_rank() >= 10 and exists (select 1 from public.meetings m where m.id = p_meeting
    and (m.created_by = (select auth.uid()) or m.recorder_id = (select auth.uid())
         or m.chair_id = (select auth.uid()) or app.my_rank() >= 60))
$$;
create or replace function app.touch_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;
create trigger meetings_touch before update on public.meetings
  for each row execute function app.touch_updated_at();

alter table public.meetings enable row level security;
revoke all on public.meetings from anon, authenticated;
grant select, delete on public.meetings to authenticated;
grant insert (title, kind, held_at, location, chair_id, recorder_id, attendees, guests, apologies, agenda, minutes, decisions, status, event_id, team_id, min_rank)
  on public.meetings to authenticated;
grant update (title, kind, held_at, location, chair_id, recorder_id, attendees, guests, apologies, agenda, minutes, decisions, status, event_id, min_rank)
  on public.meetings to authenticated;
grant all on public.meetings to service_role;

create policy meetings_read on public.meetings for select to authenticated
  using (app.can_see(min_rank, team_id, created_by)
         and (status = 'published' or created_by = (select auth.uid()) or recorder_id = (select auth.uid())
              or chair_id = (select auth.uid()) or app.my_rank() >= 60));
-- Organisation-wide meetings are recorded by Representatives and above; team
-- meetings by anyone on the team.
create policy meetings_add on public.meetings for insert to authenticated with check (
  created_by = (select auth.uid())
  and app.can_post_to(min_rank, team_id)
  and (team_id is not null or app.my_rank() >= 50)
);
create policy meetings_edit on public.meetings for update to authenticated
  using (app.can_edit_meeting(id)) with check (app.can_edit_meeting(id) and min_rank <= greatest(app.my_rank(), 10));
create policy meetings_remove on public.meetings for delete to authenticated
  using (created_by = (select auth.uid()) or app.is_admin());

alter table public.meeting_actions enable row level security;
revoke all on public.meeting_actions from anon, authenticated;
grant select, delete on public.meeting_actions to authenticated;
grant insert (meeting_id, title, owner_id, due_on, status) on public.meeting_actions to authenticated;
grant update (title, owner_id, due_on, status) on public.meeting_actions to authenticated;
grant all on public.meeting_actions to service_role;

create policy meeting_actions_read on public.meeting_actions for select to authenticated
  using (app.can_see_meeting(meeting_id));
create policy meeting_actions_add on public.meeting_actions for insert to authenticated
  with check (created_by = (select auth.uid()) and app.can_edit_meeting(meeting_id));
-- Whoever keeps the minutes manages the items; the owner of an item can update it.
create policy meeting_actions_edit on public.meeting_actions for update to authenticated
  using (app.can_edit_meeting(meeting_id) or (owner_id = (select auth.uid()) and app.can_see_meeting(meeting_id)))
  with check (app.can_edit_meeting(meeting_id) or (owner_id = (select auth.uid()) and app.can_see_meeting(meeting_id)));
create policy meeting_actions_remove on public.meeting_actions for delete to authenticated
  using (app.can_edit_meeting(meeting_id));

create trigger audit_meetings after insert or delete on public.meetings
  for each row execute function app.audit_row();
