-- ISRK portal — operations: posts, MoUs, events, milestones, finance, social
-- media and community groups.
-- Copyright (c) Ayush Patel. All rights reserved.
--
-- Posts, MoUs, events, finance entries and social posts all start as drafts.
-- Their `status` and `request_id` columns are not writable through the API:
-- they change only when a request moves along its approval line (see the
-- approvals migration).

-- ---------------------------------------------------------------------------
-- Posts and notices
-- ---------------------------------------------------------------------------
create table public.posts (
  id           uuid primary key default gen_random_uuid(),
  title        text not null check (length(trim(title)) > 0),
  body         text not null default '',
  audience     text not null default 'members' check (audience in ('public', 'members')),
  status       text not null default 'draft'
               check (status in ('draft', 'in_review', 'published', 'rejected', 'archived')),
  published_at timestamptz,
  request_id   uuid,
  created_by   uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at   timestamptz not null default now()
);

alter table public.posts enable row level security;
revoke all on public.posts from anon, authenticated;
grant select on public.posts to anon, authenticated;
grant delete on public.posts to authenticated;
grant insert (title, body, audience) on public.posts to authenticated;
grant update (title, body, audience) on public.posts to authenticated;

create policy posts_read_public on public.posts for select to anon
  using (status = 'published' and audience = 'public');
create policy posts_read on public.posts for select to authenticated using (
  (status = 'published' and (audience = 'public' or app.my_rank() >= 10))
  or created_by = (select auth.uid())
  or app.my_rank() >= 60
);
create policy posts_add on public.posts for insert to authenticated
  with check (app.my_rank() >= 10 and created_by = (select auth.uid()));
create policy posts_edit on public.posts for update to authenticated
  using ((created_by = (select auth.uid()) and status in ('draft', 'rejected')) or app.is_admin())
  with check ((created_by = (select auth.uid()) and status in ('draft', 'rejected')) or app.is_admin());
create policy posts_remove on public.posts for delete to authenticated
  using ((created_by = (select auth.uid()) and status in ('draft', 'rejected')) or app.is_admin());

-- ---------------------------------------------------------------------------
-- Memoranda of Understanding
-- ---------------------------------------------------------------------------
create table public.mous (
  id              uuid primary key default gen_random_uuid(),
  title           text not null check (length(trim(title)) > 0),
  partner         text not null default '',
  organisation_id uuid references public.organisations (id) on delete set null,
  summary         text not null default '',
  document_url    text not null default '',
  starts_on       date,
  ends_on         date,
  status          text not null default 'draft'
                  check (status in ('draft', 'in_review', 'active', 'rejected', 'ended')),
  request_id      uuid,
  created_by      uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at      timestamptz not null default now()
);

alter table public.mous enable row level security;
revoke all on public.mous from anon, authenticated;
grant select, delete on public.mous to authenticated;
grant insert (title, partner, organisation_id, summary, document_url, starts_on, ends_on)
  on public.mous to authenticated;
grant update (title, partner, organisation_id, summary, document_url, starts_on, ends_on)
  on public.mous to authenticated;

create policy mous_read on public.mous for select to authenticated using (
  (status in ('active', 'ended') and app.my_rank() >= 10)
  or created_by = (select auth.uid())
  or app.my_rank() >= 60
);
create policy mous_add on public.mous for insert to authenticated
  with check (app.my_rank() >= 50 and created_by = (select auth.uid()));
create policy mous_edit on public.mous for update to authenticated
  using ((created_by = (select auth.uid()) and status in ('draft', 'rejected')) or app.is_admin())
  with check ((created_by = (select auth.uid()) and status in ('draft', 'rejected')) or app.is_admin());
create policy mous_remove on public.mous for delete to authenticated
  using ((created_by = (select auth.uid()) and status in ('draft', 'rejected')) or app.is_admin());

-- ---------------------------------------------------------------------------
-- Events and RSVPs
-- ---------------------------------------------------------------------------
create table public.events (
  id          uuid primary key default gen_random_uuid(),
  title       text not null check (length(trim(title)) > 0),
  description text not null default '',
  starts_at   timestamptz not null,
  ends_at     timestamptz,
  location    text not null default '',
  online_url  text not null default '',
  team_id     uuid references public.teams (id) on delete set null,
  audience    text not null default 'members' check (audience in ('public', 'members')),
  capacity    int check (capacity is null or capacity > 0),
  status      text not null default 'draft'
              check (status in ('draft', 'in_review', 'scheduled', 'rejected', 'cancelled', 'completed')),
  request_id  uuid,
  created_by  uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  check (ends_at is null or ends_at >= starts_at)
);

create table public.event_rsvps (
  event_id   uuid not null references public.events (id) on delete cascade,
  profile_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  response   text not null check (response in ('going', 'maybe', 'declined')),
  created_at timestamptz not null default now(),
  primary key (event_id, profile_id)
);

alter table public.events      enable row level security;
alter table public.event_rsvps enable row level security;
revoke all on public.events, public.event_rsvps from anon, authenticated;
grant select on public.events to anon, authenticated;
grant delete on public.events to authenticated;
grant insert (title, description, starts_at, ends_at, location, online_url, team_id, audience, capacity)
  on public.events to authenticated;
grant update (title, description, starts_at, ends_at, location, online_url, team_id, audience, capacity)
  on public.events to authenticated;
grant select, delete on public.event_rsvps to authenticated;
grant insert (event_id, response) on public.event_rsvps to authenticated;
grant update (response) on public.event_rsvps to authenticated;

create policy events_read_public on public.events for select to anon
  using (status in ('scheduled', 'completed') and audience = 'public');
create policy events_read on public.events for select to authenticated using (
  (status in ('scheduled', 'completed', 'cancelled') and (audience = 'public' or app.my_rank() >= 10))
  or created_by = (select auth.uid())
  or app.my_rank() >= 60
);
create policy events_add on public.events for insert to authenticated
  with check (app.my_rank() >= 10 and created_by = (select auth.uid()));
-- The organiser edits a draft; Executive Secretary and above can adjust a
-- scheduled event (time, place) without sending it back for approval.
create policy events_edit on public.events for update to authenticated
  using ((created_by = (select auth.uid()) and status in ('draft', 'rejected')) or app.my_rank() >= 60)
  with check ((created_by = (select auth.uid()) and status in ('draft', 'rejected')) or app.my_rank() >= 60);
create policy events_remove on public.events for delete to authenticated
  using ((created_by = (select auth.uid()) and status in ('draft', 'rejected')) or app.is_admin());

create or replace function app.event_accepts_rsvp(p_event uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.events e where e.id = p_event and e.status = 'scheduled')
$$;

create policy rsvps_read on public.event_rsvps for select to authenticated using (app.my_rank() >= 10);
create policy rsvps_add on public.event_rsvps for insert to authenticated
  with check (app.my_rank() >= 10 and profile_id = (select auth.uid()) and app.event_accepts_rsvp(event_id));
create policy rsvps_edit on public.event_rsvps for update to authenticated
  using (profile_id = (select auth.uid())) with check (profile_id = (select auth.uid()));
create policy rsvps_remove on public.event_rsvps for delete to authenticated
  using (profile_id = (select auth.uid()));

-- Executive Secretary and above mark a scheduled event cancelled or completed.
create or replace function public.set_event_status(p_event uuid, p_status text)
returns void language plpgsql security definer set search_path = '' as $$
declare e public.events;
begin
  if app.my_rank() < 60 then raise exception 'Only the Executive Secretary and above can do this.'; end if;
  if p_status not in ('scheduled', 'cancelled', 'completed') then raise exception 'Unknown status.'; end if;
  select * into e from public.events where id = p_event;
  if not found then raise exception 'Event not found.'; end if;
  if e.status not in ('scheduled', 'cancelled', 'completed') then
    raise exception 'Only an approved event can be cancelled or completed.';
  end if;
  update public.events set status = p_status where id = p_event;
  perform app.audit('set_status', 'events', p_event::text, e.title || ' -> ' || p_status);
end $$;
revoke execute on function public.set_event_status(uuid, text) from public, anon;
grant execute on function public.set_event_status(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Milestones
-- ---------------------------------------------------------------------------
create table public.milestones (
  id          uuid primary key default gen_random_uuid(),
  title       text not null check (length(trim(title)) > 0),
  description text not null default '',
  due_on      date,
  status      text not null default 'planned' check (status in ('planned', 'in_progress', 'blocked', 'done')),
  progress    int  not null default 0 check (progress between 0 and 100),
  owner_id    uuid references public.profiles (id) on delete set null,
  team_id     uuid references public.teams (id) on delete cascade,
  min_rank    int  not null default 10,
  created_by  uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now()
);

alter table public.milestones enable row level security;
revoke all on public.milestones from anon, authenticated;
grant select, delete on public.milestones to authenticated;
grant insert (title, description, due_on, status, progress, owner_id, team_id, min_rank)
  on public.milestones to authenticated;
grant update (title, description, due_on, status, progress, owner_id, min_rank)
  on public.milestones to authenticated;

create policy milestones_read on public.milestones for select to authenticated
  using (app.can_see(min_rank, team_id, created_by));
-- Organisation-wide milestones are set by Representatives and above; team
-- milestones by anyone on the team.
create policy milestones_add on public.milestones for insert to authenticated with check (
  created_by = (select auth.uid())
  and app.can_post_to(min_rank, team_id)
  and (team_id is not null or app.my_rank() >= 50)
);
create policy milestones_edit on public.milestones for update to authenticated
  using (created_by = (select auth.uid()) or owner_id = (select auth.uid()) or app.my_rank() >= 60)
  with check (created_by = (select auth.uid()) or owner_id = (select auth.uid()) or app.my_rank() >= 60);
create policy milestones_remove on public.milestones for delete to authenticated
  using (created_by = (select auth.uid()) or app.is_admin());

-- ---------------------------------------------------------------------------
-- Finance ledger. Entries count towards the books only once approved.
-- ---------------------------------------------------------------------------
create table public.finance_entries (
  id          uuid primary key default gen_random_uuid(),
  kind        text not null check (kind in ('income', 'expense')),
  category    text not null default 'General',
  amount      numeric(14, 2) not null check (amount > 0),
  currency    text not null default 'KRW',
  occurred_on date not null default current_date,
  description text not null check (length(trim(description)) > 0),
  receipt_url text not null default '',
  event_id    uuid references public.events (id) on delete set null,
  team_id     uuid references public.teams (id) on delete set null,
  status      text not null default 'draft' check (status in ('draft', 'in_review', 'approved', 'rejected')),
  request_id  uuid,
  created_by  uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now()
);

alter table public.finance_entries enable row level security;
revoke all on public.finance_entries from anon, authenticated;
grant select, delete on public.finance_entries to authenticated;
grant insert (kind, category, amount, currency, occurred_on, description, receipt_url, event_id, team_id)
  on public.finance_entries to authenticated;
grant update (kind, category, amount, currency, occurred_on, description, receipt_url, event_id, team_id)
  on public.finance_entries to authenticated;

-- The ledger is open to Embassy, Representatives and above; other members see
-- only what they submitted themselves.
create policy finance_read on public.finance_entries for select to authenticated
  using (created_by = (select auth.uid()) or app.my_rank() >= 40);
create policy finance_add on public.finance_entries for insert to authenticated
  with check (app.my_rank() >= 10 and created_by = (select auth.uid()));
create policy finance_edit on public.finance_entries for update to authenticated
  using ((created_by = (select auth.uid()) and status in ('draft', 'rejected')) or app.is_admin())
  with check ((created_by = (select auth.uid()) and status in ('draft', 'rejected')) or app.is_admin());
create policy finance_remove on public.finance_entries for delete to authenticated
  using ((created_by = (select auth.uid()) and status in ('draft', 'rejected')) or app.is_admin());

-- ---------------------------------------------------------------------------
-- Social media: official channels and planned posts
-- ---------------------------------------------------------------------------
create table public.sns_channels (
  id         uuid primary key default gen_random_uuid(),
  platform   text not null check (length(trim(platform)) > 0),
  handle     text not null default '',
  url        text not null default '',
  purpose    text not null default '',
  manager_id uuid references public.profiles (id) on delete set null,
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.sns_posts (
  id            uuid primary key default gen_random_uuid(),
  channel_id    uuid not null references public.sns_channels (id) on delete cascade,
  title         text not null check (length(trim(title)) > 0),
  caption       text not null default '',
  asset_url     text not null default '',
  scheduled_for timestamptz,
  status        text not null default 'draft'
                check (status in ('draft', 'in_review', 'approved', 'rejected', 'posted')),
  posted_url    text not null default '',
  request_id    uuid,
  created_by    uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at    timestamptz not null default now()
);

alter table public.sns_channels enable row level security;
alter table public.sns_posts    enable row level security;
revoke all on public.sns_channels, public.sns_posts from anon, authenticated;
grant select, delete on public.sns_channels, public.sns_posts to authenticated;
grant insert (platform, handle, url, purpose, manager_id) on public.sns_channels to authenticated;
grant update (platform, handle, url, purpose, manager_id) on public.sns_channels to authenticated;
grant insert (channel_id, title, caption, asset_url, scheduled_for) on public.sns_posts to authenticated;
grant update (channel_id, title, caption, asset_url, scheduled_for) on public.sns_posts to authenticated;

create policy sns_channels_read on public.sns_channels for select to authenticated
  using (app.my_rank() >= 10);
create policy sns_channels_write on public.sns_channels for all to authenticated
  using (app.my_rank() >= 60) with check (app.my_rank() >= 60);

create policy sns_posts_read on public.sns_posts for select to authenticated using (
  (status in ('approved', 'posted') and app.my_rank() >= 10)
  or created_by = (select auth.uid())
  or app.my_rank() >= 50
);
create policy sns_posts_add on public.sns_posts for insert to authenticated
  with check (app.my_rank() >= 10 and created_by = (select auth.uid()));
create policy sns_posts_edit on public.sns_posts for update to authenticated
  using ((created_by = (select auth.uid()) and status in ('draft', 'rejected')) or app.is_admin())
  with check ((created_by = (select auth.uid()) and status in ('draft', 'rejected')) or app.is_admin());
create policy sns_posts_remove on public.sns_posts for delete to authenticated
  using ((created_by = (select auth.uid()) and status in ('draft', 'rejected')) or app.is_admin());

-- The channel's manager (or Executive Secretary and above) records that an
-- approved post has gone out.
create or replace function public.mark_sns_posted(p_post uuid, p_url text)
returns void language plpgsql security definer set search_path = '' as $$
declare s public.sns_posts; manager uuid;
begin
  select * into s from public.sns_posts where id = p_post;
  if not found then raise exception 'Post not found.'; end if;
  select manager_id into manager from public.sns_channels where id = s.channel_id;
  if not (app.my_rank() >= 60 or manager = (select auth.uid())) then
    raise exception 'Only the channel manager or the Executive Secretary and above can do this.';
  end if;
  if s.status <> 'approved' then raise exception 'Only an approved post can be marked as posted.'; end if;
  update public.sns_posts set status = 'posted', posted_url = coalesce(p_url, '') where id = p_post;
  perform app.audit('posted', 'sns_posts', p_post::text, s.title);
end $$;
revoke execute on function public.mark_sns_posted(uuid, text) from public, anon;
grant execute on function public.mark_sns_posted(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Community groups (chat groups by city, university or interest)
-- ---------------------------------------------------------------------------
create table public.groups (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (length(trim(name)) > 0),
  platform   text not null default '',
  region     text not null default '',
  purpose    text not null default '',
  link       text not null default '',
  manager_id uuid references public.profiles (id) on delete set null,
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.groups enable row level security;
revoke all on public.groups from anon, authenticated;
grant select, delete on public.groups to authenticated;
grant insert (name, platform, region, purpose, link, manager_id) on public.groups to authenticated;
grant update (name, platform, region, purpose, link, manager_id) on public.groups to authenticated;

create policy groups_read on public.groups for select to authenticated using (app.my_rank() >= 10);
create policy groups_add on public.groups for insert to authenticated
  with check (app.my_rank() >= 50 and created_by = (select auth.uid()));
create policy groups_edit on public.groups for update to authenticated
  using (created_by = (select auth.uid()) or manager_id = (select auth.uid()) or app.my_rank() >= 60)
  with check (created_by = (select auth.uid()) or manager_id = (select auth.uid()) or app.my_rank() >= 60);
create policy groups_remove on public.groups for delete to authenticated
  using (created_by = (select auth.uid()) or app.is_admin());

create trigger audit_posts after insert or update or delete on public.posts
  for each row execute function app.audit_row();
create trigger audit_mous after insert or update or delete on public.mous
  for each row execute function app.audit_row();
create trigger audit_events after insert or update or delete on public.events
  for each row execute function app.audit_row();
create trigger audit_milestones after insert or delete on public.milestones
  for each row execute function app.audit_row();
create trigger audit_finance after insert or update or delete on public.finance_entries
  for each row execute function app.audit_row();
create trigger audit_sns_channels after insert or update or delete on public.sns_channels
  for each row execute function app.audit_row();
create trigger audit_sns_posts after insert or update or delete on public.sns_posts
  for each row execute function app.audit_row();
create trigger audit_groups after insert or update or delete on public.groups
  for each row execute function app.audit_row();
