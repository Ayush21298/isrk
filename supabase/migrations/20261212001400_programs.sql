-- ISRK portal — programs: the running order of an event, who does what, and
-- the material each part needs (videos, songs, scripts, captions and so on).
-- Copyright (c) Ayush Patel. All rights reserved.

create table public.programs (
  id          uuid primary key default gen_random_uuid(),
  title       text not null check (length(trim(title)) > 0),
  description text not null default '',
  starts_at   timestamptz,
  venue       text not null default '',
  status      text not null default 'planning' check (status in ('planning', 'rehearsal', 'ready', 'done', 'cancelled')),
  owner_id    uuid references public.profiles (id) on delete set null,
  event_id    uuid references public.events (id) on delete set null,
  team_id     uuid references public.teams (id) on delete cascade,
  min_rank    int  not null default 10,
  created_by  uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now()
);

-- One line of the running order.
create table public.program_items (
  id           uuid primary key default gen_random_uuid(),
  program_id   uuid not null references public.programs (id) on delete cascade,
  sort         int  not null default 0,
  title        text not null check (length(trim(title)) > 0),
  kind         text not null default 'other' check (kind in ('opening', 'speech', 'performance', 'song', 'dance', 'video', 'ceremony', 'award', 'game', 'announcement', 'break', 'closing', 'other')),
  duration_min int  not null default 5 check (duration_min between 0 and 600),
  owner_id     uuid references public.profiles (id) on delete set null,
  assignees    uuid[] not null default '{}',
  performers   text not null default '',
  cue          text not null default '',
  notes        text not null default '',
  status       text not null default 'planned' check (status in ('planned', 'in_progress', 'ready', 'done', 'dropped')),
  due_on       date,
  created_by   uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at   timestamptz not null default now()
);
create index program_items_program on public.program_items (program_id, sort);

-- Material and equipment a program needs, optionally tied to one line of it.
create table public.program_resources (
  id         uuid primary key default gen_random_uuid(),
  program_id uuid not null references public.programs (id) on delete cascade,
  item_id    uuid references public.program_items (id) on delete set null,
  kind       text not null default 'other' check (kind in ('video', 'song', 'script', 'caption', 'slides', 'image', 'costume', 'prop', 'equipment', 'document', 'other')),
  title      text not null check (length(trim(title)) > 0),
  url        text not null default '',
  notes      text not null default '',
  owner_id   uuid references public.profiles (id) on delete set null,
  due_on     date,
  status     text not null default 'needed' check (status in ('needed', 'in_progress', 'review', 'ready')),
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index program_resources_program on public.program_resources (program_id);

create or replace function app.can_see_program(p_program uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.programs p where p.id = p_program and app.can_see(p.min_rank, p.team_id, p.created_by))
$$;
create or replace function app.can_edit_program(p_program uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select app.my_rank() >= 10 and exists (select 1 from public.programs p where p.id = p_program
    and (p.created_by = (select auth.uid()) or p.owner_id = (select auth.uid()) or app.my_rank() >= 60))
$$;

alter table public.programs enable row level security;
revoke all on public.programs from anon, authenticated;
grant select, delete on public.programs to authenticated;
grant insert (title, description, starts_at, venue, status, owner_id, event_id, team_id, min_rank) on public.programs to authenticated;
grant update (title, description, starts_at, venue, status, owner_id, event_id, min_rank) on public.programs to authenticated;
grant all on public.programs to service_role;

create policy programs_read on public.programs for select to authenticated
  using (app.can_see(min_rank, team_id, created_by));
create policy programs_add on public.programs for insert to authenticated with check (
  created_by = (select auth.uid())
  and app.can_post_to(min_rank, team_id)
  and (team_id is not null or app.my_rank() >= 50)
);
create policy programs_edit on public.programs for update to authenticated
  using (app.can_edit_program(id)) with check (app.can_edit_program(id) and min_rank <= greatest(app.my_rank(), 10));
create policy programs_remove on public.programs for delete to authenticated
  using (created_by = (select auth.uid()) or app.is_admin());

alter table public.program_items enable row level security;
revoke all on public.program_items from anon, authenticated;
grant select, delete on public.program_items to authenticated;
grant insert (program_id, sort, title, kind, duration_min, owner_id, assignees, performers, cue, notes, status, due_on) on public.program_items to authenticated;
grant update (sort, title, kind, duration_min, owner_id, assignees, performers, cue, notes, status, due_on) on public.program_items to authenticated;
grant all on public.program_items to service_role;

create policy program_items_read on public.program_items for select to authenticated
  using (app.can_see_program(program_id));
create policy program_items_add on public.program_items for insert to authenticated
  with check (created_by = (select auth.uid()) and app.can_edit_program(program_id));
-- The program's owners manage the running order; whoever owns or is assigned
-- to a line can update that line.
create policy program_items_edit on public.program_items for update to authenticated
  using (app.can_edit_program(program_id)
         or (app.can_see_program(program_id) and (owner_id = (select auth.uid()) or (select auth.uid()) = any (assignees))))
  with check (app.can_edit_program(program_id)
         or (app.can_see_program(program_id) and (owner_id = (select auth.uid()) or (select auth.uid()) = any (assignees))));
create policy program_items_remove on public.program_items for delete to authenticated
  using (app.can_edit_program(program_id));

alter table public.program_resources enable row level security;
revoke all on public.program_resources from anon, authenticated;
grant select, delete on public.program_resources to authenticated;
grant insert (program_id, item_id, kind, title, url, notes, owner_id, due_on, status) on public.program_resources to authenticated;
grant update (item_id, kind, title, url, notes, owner_id, due_on, status) on public.program_resources to authenticated;
grant all on public.program_resources to service_role;

create policy program_resources_read on public.program_resources for select to authenticated
  using (app.can_see_program(program_id));
-- Anyone who can see a program can offer material for it; the program's owners
-- and the resource's own owner keep it up to date.
create policy program_resources_add on public.program_resources for insert to authenticated
  with check (created_by = (select auth.uid()) and app.can_see_program(program_id));
create policy program_resources_edit on public.program_resources for update to authenticated
  using (app.can_edit_program(program_id)
         or (app.can_see_program(program_id) and (owner_id = (select auth.uid()) or created_by = (select auth.uid()))))
  with check (app.can_edit_program(program_id)
         or (app.can_see_program(program_id) and (owner_id = (select auth.uid()) or created_by = (select auth.uid()))));
create policy program_resources_remove on public.program_resources for delete to authenticated
  using (app.can_edit_program(program_id) or created_by = (select auth.uid()));

create trigger audit_programs after insert or delete on public.programs
  for each row execute function app.audit_row();
