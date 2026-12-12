-- ISRK portal — approvals: request types with approval lines, requests, and
-- comments.
-- Copyright (c) Ayush Patel. All rights reserved.

-- ---------------------------------------------------------------------------
-- Request types ("workflows"). Each has an approval line: an ordered list of
-- steps, each owned by a level. Any member can propose a new type; it can be
-- used once an admin registers it.
-- ---------------------------------------------------------------------------
create table public.workflows (
  id          uuid primary key default gen_random_uuid(),
  key         text unique,
  name        text not null check (length(trim(name)) > 0),
  description text not null default '',
  -- When set, requests of this type carry a record of that kind (a post, an
  -- MoU, an event, a finance entry or a social post) and approving the
  -- request publishes / activates that record.
  entity      text check (entity in ('post', 'mou', 'event', 'finance', 'sns_post')),
  -- Extra questions asked on the request form: [{ "label": "...", "required": true }]
  fields      jsonb not null default '[]'::jsonb check (jsonb_typeof(fields) = 'array'),
  -- Approval line: [{ "label": "...", "level": "president" }, ...]
  steps       jsonb not null check (jsonb_typeof(steps) = 'array' and jsonb_array_length(steps) between 1 and 8),
  status      text not null default 'proposed' check (status in ('proposed', 'registered', 'rejected', 'retired')),
  proposed_by uuid default auth.uid() references public.profiles (id) on delete set null,
  reviewed_by uuid references public.profiles (id) on delete set null,
  reviewed_at timestamptz,
  review_note text not null default '',
  created_at  timestamptz not null default now()
);

-- Every step must name a real level, and "Everyone" cannot be an approver.
create or replace function app.check_workflow_steps()
returns trigger language plpgsql set search_path = '' as $$
declare s jsonb;
begin
  for s in select * from jsonb_array_elements(new.steps) loop
    if app.rank_of(s ->> 'level') < 40 then
      raise exception 'Each approval step needs an approver level (Embassy or above).';
    end if;
    if length(trim(coalesce(s ->> 'label', ''))) = 0 then
      raise exception 'Each approval step needs a name.';
    end if;
  end loop;
  return new;
end $$;
create trigger workflows_check_steps before insert or update of steps on public.workflows
  for each row execute function app.check_workflow_steps();

alter table public.workflows enable row level security;
revoke all on public.workflows from anon, authenticated;
grant select on public.workflows to authenticated;
grant insert (name, description, fields, steps) on public.workflows to authenticated;
grant update (name, description, fields, steps) on public.workflows to authenticated;

create policy workflows_read on public.workflows for select to authenticated using (
  app.my_rank() >= 10 and (status = 'registered' or proposed_by = (select auth.uid()) or app.is_admin())
);
create policy workflows_propose on public.workflows for insert to authenticated
  with check (app.my_rank() >= 10 and proposed_by = (select auth.uid()));
-- A proposer can fix their proposal until it is reviewed; admins can edit any
-- approval line. Requests already in flight keep the line they started with.
create policy workflows_edit on public.workflows for update to authenticated
  using ((proposed_by = (select auth.uid()) and status = 'proposed') or app.is_admin())
  with check ((proposed_by = (select auth.uid()) and status = 'proposed') or app.is_admin());

-- Any admin registers, rejects or retires a request type.
create or replace function public.review_workflow(p_workflow uuid, p_status text, p_note text default '')
returns void language plpgsql security definer set search_path = '' as $$
declare w public.workflows;
begin
  if not app.is_admin() then raise exception 'Only admins can register request types.'; end if;
  if p_status not in ('registered', 'rejected', 'retired') then raise exception 'Unknown status.'; end if;
  select * into w from public.workflows where id = p_workflow;
  if not found then raise exception 'Request type not found.'; end if;
  if w.key is not null and p_status <> 'registered' then
    raise exception 'Built-in request types cannot be removed.';
  end if;
  update public.workflows
     set status = p_status, reviewed_by = (select auth.uid()), reviewed_at = now(),
         review_note = coalesce(p_note, '')
   where id = p_workflow;
  perform app.audit(p_status, 'workflows', p_workflow::text, w.name);
end $$;

-- ---------------------------------------------------------------------------
-- Requests
-- ---------------------------------------------------------------------------
create table public.requests (
  id            uuid primary key default gen_random_uuid(),
  workflow_id   uuid not null references public.workflows (id),
  workflow_name text not null,
  steps         jsonb not null,          -- the approval line as it was when submitted
  title         text not null check (length(trim(title)) > 0),
  details       text not null default '',
  data          jsonb not null default '{}'::jsonb,   -- answers and a snapshot of the attached record
  entity        text,
  entity_id     uuid,
  status        text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'withdrawn')),
  current_step  int  not null default 0,
  created_by    uuid references public.profiles (id) on delete set null,
  created_at    timestamptz not null default now(),
  decided_at    timestamptz
);
create index requests_status on public.requests (status, created_at desc);

create table public.request_actions (
  id         bigint generated always as identity primary key,
  request_id uuid not null references public.requests (id) on delete cascade,
  step_label text not null default '',
  actor      uuid references public.profiles (id) on delete set null,
  action     text not null check (action in ('submitted', 'approved', 'rejected', 'withdrawn')),
  override   boolean not null default false,
  note       text not null default '',
  at         timestamptz not null default now()
);

-- A request is visible to whoever raised it, to every level on its approval
-- line, and to the Executive Secretary and above.
create or replace function app.can_see_request(p_steps jsonb, p_author uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select app.my_rank() >= 10 and (
    p_author = (select auth.uid())
    or app.my_rank() >= 60
    or exists (select 1 from jsonb_array_elements(p_steps) s where s ->> 'level' = app.my_level())
  )
$$;

alter table public.requests        enable row level security;
alter table public.request_actions enable row level security;
-- Read-only through the API: submit_request() and act_on_request() are the
-- only way to create or move a request.
revoke all on public.requests, public.request_actions from anon, authenticated;
grant select on public.requests, public.request_actions to authenticated;

create policy requests_read on public.requests for select to authenticated
  using (app.can_see_request(steps, created_by));
create policy request_actions_read on public.request_actions for select to authenticated
  using (exists (select 1 from public.requests r
                 where r.id = request_id and app.can_see_request(r.steps, r.created_by)));

-- Moves the record attached to a request to a new status.
create or replace function app.set_entity_status(p_entity text, p_id uuid, p_status text, p_request uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  case p_entity
    when 'post' then
      update public.posts set status = p_status, request_id = p_request,
        published_at = case when p_status = 'published' then now() else published_at end where id = p_id;
    when 'mou' then
      update public.mous set status = p_status, request_id = p_request where id = p_id;
    when 'event' then
      update public.events set status = p_status, request_id = p_request where id = p_id;
    when 'finance' then
      update public.finance_entries set status = p_status, request_id = p_request where id = p_id;
    when 'sns_post' then
      update public.sns_posts set status = p_status, request_id = p_request where id = p_id;
    else null;
  end case;
end $$;

-- The status a record takes once its request is fully approved.
create or replace function app.approved_status(p_entity text)
returns text language sql immutable set search_path = '' as $$
  select case p_entity when 'post' then 'published' when 'mou' then 'active'
    when 'event' then 'scheduled' when 'finance' then 'approved' when 'sns_post' then 'approved' end
$$;

-- Raise a request. For built-in types that carry a record, pass the record:
-- it must be the caller's own draft (or the caller is Executive Secretary or
-- above), and it is locked as "in review" until the request is decided.
create or replace function public.submit_request(
  p_workflow uuid, p_title text, p_details text default '', p_data jsonb default '{}'::jsonb,
  p_entity_id uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  w public.workflows; me uuid := (select auth.uid()); rid uuid; snap jsonb := '{}'::jsonb;
  e_owner uuid; e_status text;
begin
  if app.my_rank() < 10 then raise exception 'Only approved members can raise requests.'; end if;
  select * into w from public.workflows where id = p_workflow;
  if not found or w.status <> 'registered' then raise exception 'This request type is not registered.'; end if;
  if length(trim(coalesce(p_title, ''))) = 0 then raise exception 'A title is required.'; end if;

  if w.entity is not null then
    if p_entity_id is null then raise exception 'This request type needs a record attached.'; end if;
    case w.entity
      when 'post' then
        select created_by, status, to_jsonb(t) into e_owner, e_status, snap from public.posts t where id = p_entity_id;
      when 'mou' then
        select created_by, status, to_jsonb(t) into e_owner, e_status, snap from public.mous t where id = p_entity_id;
      when 'event' then
        select created_by, status, to_jsonb(t) into e_owner, e_status, snap from public.events t where id = p_entity_id;
      when 'finance' then
        select created_by, status, to_jsonb(t) into e_owner, e_status, snap from public.finance_entries t where id = p_entity_id;
      when 'sns_post' then
        select created_by, status, to_jsonb(t) into e_owner, e_status, snap from public.sns_posts t where id = p_entity_id;
    end case;
    if e_status is null then raise exception 'The attached record was not found.'; end if;
    if not (e_owner = me or app.my_rank() >= 60) then
      raise exception 'You can only submit your own records for approval.';
    end if;
    if e_status not in ('draft', 'rejected') then
      raise exception 'This record has already been submitted.';
    end if;
  end if;

  insert into public.requests (workflow_id, workflow_name, steps, title, details, data, entity, entity_id, created_by)
  values (w.id, w.name, w.steps, trim(p_title), coalesce(p_details, ''),
          jsonb_build_object('answers', coalesce(p_data, '{}'::jsonb), 'record', snap),
          w.entity, p_entity_id, me)
  returning id into rid;
  insert into public.request_actions (request_id, actor, action) values (rid, me, 'submitted');
  if w.entity is not null then
    perform app.set_entity_status(w.entity, p_entity_id, 'in_review', rid);
  end if;
  perform app.audit('submitted', 'requests', rid::text, w.name || ': ' || trim(p_title));
  return rid;
end $$;

-- Approve, reject or withdraw.
--   * The current step belongs to one level; a member at that level acts on it
--     (an "admin" step can be taken by any admin or superadmin).
--   * Nobody approves their own request.
--   * A superadmin may act on any step when the line is stuck; that is
--     recorded as an override.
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
    if app.is_superadmin() then is_override := true;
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

revoke execute on function public.review_workflow(uuid, text, text),
  public.submit_request(uuid, text, text, jsonb, uuid),
  public.act_on_request(uuid, text, text) from public, anon;
grant execute on function public.review_workflow(uuid, text, text),
  public.submit_request(uuid, text, text, jsonb, uuid),
  public.act_on_request(uuid, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Comments (on discussions, decisions, requests, events and milestones)
-- ---------------------------------------------------------------------------
create table public.comments (
  id         uuid primary key default gen_random_uuid(),
  entity     text not null check (entity in ('discussion', 'decision', 'request', 'event', 'milestone')),
  entity_id  uuid not null,
  body       text not null check (length(trim(body)) > 0),
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index comments_entity on public.comments (entity, entity_id, created_at);

-- A comment is visible to whoever can see the thing it is attached to.
create or replace function app.can_see_entity(p_entity text, p_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select case p_entity
    when 'discussion' then exists (select 1 from public.discussions d
      where d.id = p_id and app.can_see(d.min_rank, d.team_id, d.created_by))
    when 'decision' then exists (select 1 from public.decisions d
      where d.id = p_id and app.can_see(d.min_rank, d.team_id, d.created_by))
    when 'milestone' then exists (select 1 from public.milestones m
      where m.id = p_id and app.can_see(m.min_rank, m.team_id, m.created_by))
    when 'request' then exists (select 1 from public.requests r
      where r.id = p_id and app.can_see_request(r.steps, r.created_by))
    when 'event' then exists (select 1 from public.events e
      where e.id = p_id and app.my_rank() >= 10
        and (e.status in ('scheduled', 'completed', 'cancelled')
             or e.created_by = (select auth.uid()) or app.my_rank() >= 60))
    else false end
$$;

create or replace function app.discussion_is_open(p_entity text, p_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select p_entity <> 'discussion'
      or exists (select 1 from public.discussions d where d.id = p_id and d.status = 'open')
$$;

alter table public.comments enable row level security;
revoke all on public.comments from anon, authenticated;
grant select, delete on public.comments to authenticated;
grant insert (entity, entity_id, body) on public.comments to authenticated;

create policy comments_read on public.comments for select to authenticated
  using (app.can_see_entity(entity, entity_id));
create policy comments_add on public.comments for insert to authenticated with check (
  created_by = (select auth.uid())
  and app.can_see_entity(entity, entity_id)
  and app.discussion_is_open(entity, entity_id)
);
create policy comments_remove on public.comments for delete to authenticated
  using (created_by = (select auth.uid()) or app.is_admin());

create trigger audit_workflows after insert on public.workflows
  for each row execute function app.audit_row();
