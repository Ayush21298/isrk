-- ISRK portal — forms and surveys.
-- Copyright (c) Ayush Patel. All rights reserved.
--
-- A form is a list of questions kept as JSON. Answers never go straight into
-- the table: `submit_form` checks that the form is open, that the member may
-- answer, and that every required question is answered. For an anonymous form
-- the answers are stored without the member's identity; a separate list only
-- remembers that the member has answered, so nobody can answer twice.

create table public.forms (
  id            uuid primary key default gen_random_uuid(),
  title         text not null check (length(trim(title)) > 0),
  description   text not null default '',
  kind          text not null default 'form' check (kind in ('form', 'survey', 'registration', 'feedback', 'poll')),
  fields        jsonb not null default '[]'::jsonb,
  status        text not null default 'draft' check (status in ('draft', 'open', 'closed')),
  closes_at     timestamptz,
  anonymous     boolean not null default false,
  allow_edit    boolean not null default true,
  max_responses int check (max_responses is null or max_responses > 0),
  results_to    text not null default 'owners' check (results_to in ('owners', 'respondents', 'audience')),
  confirmation  text not null default '',
  owner_id      uuid references public.profiles (id) on delete set null,
  event_id      uuid references public.events (id) on delete set null,
  team_id       uuid references public.teams (id) on delete cascade,
  min_rank      int  not null default 10,
  created_by    uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table public.form_responses (
  id            uuid primary key default gen_random_uuid(),
  form_id       uuid not null references public.forms (id) on delete cascade,
  respondent_id uuid references public.profiles (id) on delete set null,
  answers       jsonb not null default '{}'::jsonb,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index form_responses_form on public.form_responses (form_id, created_at);

-- Who has answered which form (kept apart from the answers).
create table public.form_respondents (
  form_id      uuid not null references public.forms (id) on delete cascade,
  profile_id   uuid not null references public.profiles (id) on delete cascade,
  responded_at timestamptz not null default now(),
  primary key (form_id, profile_id)
);

-- Questions must be well formed: an id, a known type, a label, and choices where needed.
create or replace function app.check_form_fields()
returns trigger language plpgsql set search_path = '' as $$
declare f jsonb; ids text[] := '{}';
begin
  if jsonb_typeof(new.fields) <> 'array' then raise exception 'The questions are not in the expected format.'; end if;
  if jsonb_array_length(new.fields) > 100 then raise exception 'A form can have at most 100 questions.'; end if;
  for f in select * from jsonb_array_elements(new.fields) loop
    if jsonb_typeof(f) <> 'object' or coalesce(f ->> 'id', '') !~ '^[a-z0-9_]{1,24}$' then raise exception 'A question is missing its identifier.'; end if;
    if (f ->> 'id') = any (ids) then raise exception 'Two questions share the same identifier.'; end if;
    ids := ids || (f ->> 'id');
    if coalesce(f ->> 'type', '') not in ('text', 'paragraph', 'choice', 'multi', 'dropdown', 'yesno', 'scale', 'rating', 'number', 'date', 'time', 'email', 'phone', 'url', 'section') then
      raise exception 'Unknown question type: %', coalesce(f ->> 'type', '(none)');
    end if;
    if length(trim(coalesce(f ->> 'label', ''))) = 0 then raise exception 'Every question needs its text.'; end if;
    if (f ->> 'type') in ('choice', 'multi', 'dropdown')
       and (jsonb_typeof(f -> 'options') is distinct from 'array' or jsonb_array_length(f -> 'options') = 0) then
      raise exception 'The question "%" needs at least one choice.', f ->> 'label';
    end if;
  end loop;
  new.updated_at := now();
  return new;
end $$;
create trigger forms_check before insert or update on public.forms
  for each row execute function app.check_form_fields();

create or replace function app.manages_form(p_form uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select app.my_rank() >= 10 and exists (select 1 from public.forms f where f.id = p_form
    and (f.created_by = (select auth.uid()) or f.owner_id = (select auth.uid()) or app.is_admin()))
$$;
create or replace function app.can_see_form(p_form uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.forms f where f.id = p_form
    and app.can_see(f.min_rank, f.team_id, f.created_by)
    and (f.status <> 'draft' or f.created_by = (select auth.uid()) or f.owner_id = (select auth.uid()) or app.is_admin()))
$$;

alter table public.forms enable row level security;
revoke all on public.forms from anon, authenticated;
grant select, delete on public.forms to authenticated;
grant insert (title, description, kind, fields, status, closes_at, anonymous, allow_edit, max_responses, results_to, confirmation, owner_id, event_id, team_id, min_rank)
  on public.forms to authenticated;
grant update (title, description, kind, fields, status, closes_at, allow_edit, max_responses, results_to, confirmation, owner_id, event_id, min_rank)
  on public.forms to authenticated;
grant all on public.forms to service_role;

create policy forms_read on public.forms for select to authenticated
  using (app.can_see(min_rank, team_id, created_by)
         and (status <> 'draft' or created_by = (select auth.uid()) or owner_id = (select auth.uid()) or app.is_admin()));
-- Organisation-wide forms are opened by Representatives and above; team forms
-- by anyone on the team.
create policy forms_add on public.forms for insert to authenticated with check (
  created_by = (select auth.uid())
  and app.can_post_to(min_rank, team_id)
  and (team_id is not null or app.my_rank() >= 50)
);
create policy forms_edit on public.forms for update to authenticated
  using (app.manages_form(id)) with check (app.manages_form(id) and min_rank <= greatest(app.my_rank(), 10));
create policy forms_remove on public.forms for delete to authenticated
  using (created_by = (select auth.uid()) or app.is_admin());

-- Answers: a member reads their own; the form's owners read all of them (for
-- an anonymous form these carry no name). Only owners can delete an answer.
alter table public.form_responses enable row level security;
revoke all on public.form_responses from anon, authenticated;
grant select, delete on public.form_responses to authenticated;
grant all on public.form_responses to service_role;
create policy form_responses_read on public.form_responses for select to authenticated
  using (respondent_id = (select auth.uid()) or app.manages_form(form_id));
create policy form_responses_remove on public.form_responses for delete to authenticated
  using (app.manages_form(form_id));

alter table public.form_respondents enable row level security;
revoke all on public.form_respondents from anon, authenticated;
grant select on public.form_respondents to authenticated;
grant all on public.form_respondents to service_role;
create policy form_respondents_read on public.form_respondents for select to authenticated
  using (profile_id = (select auth.uid()));

create or replace function public.submit_form(p_form uuid, p_answers jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  f public.forms; fld jsonb; v jsonb; fid text; t text; shown boolean; clean jsonb := '{}'::jsonb;
  me uuid := auth.uid(); already boolean; rid uuid; n int;
begin
  select * into f from public.forms where id = p_form;
  if f.id is null or not app.can_see_form(p_form) then raise exception 'Form not found.'; end if;
  if f.status <> 'open' then raise exception 'This form is not open for answers.'; end if;
  if f.closes_at is not null and f.closes_at <= now() then raise exception 'This form has closed.'; end if;
  if jsonb_typeof(p_answers) is distinct from 'object' then raise exception 'The answers are not in the expected format.'; end if;
  already := exists (select 1 from public.form_respondents where form_id = f.id and profile_id = me);
  if already and (f.anonymous or not f.allow_edit) then raise exception 'You have already answered this form.'; end if;
  if not already and f.max_responses is not null then
    select count(*) into n from public.form_respondents where form_id = f.id;
    if n >= f.max_responses then raise exception 'This form has reached its limit of answers.'; end if;
  end if;

  for fld in select * from jsonb_array_elements(f.fields) loop
    fid := fld ->> 'id'; t := fld ->> 'type';
    if t = 'section' then continue; end if;
    -- A question shown only for a certain earlier answer is skipped otherwise.
    shown := true;
    if fld ? 'show_if' and coalesce(fld -> 'show_if' ->> 'field', '') <> '' then
      v := p_answers -> (fld -> 'show_if' ->> 'field');
      shown := case when jsonb_typeof(v) = 'array' then v ? (fld -> 'show_if' ->> 'equals')
                    else coalesce(v #>> '{}', '') = coalesce(fld -> 'show_if' ->> 'equals', '') end;
    end if;
    if not shown then continue; end if;
    v := p_answers -> fid;
    if v is null or jsonb_typeof(v) = 'null' or (jsonb_typeof(v) = 'string' and trim(v #>> '{}') = '')
       or (jsonb_typeof(v) = 'array' and jsonb_array_length(v) = 0) then
      if coalesce((fld ->> 'required')::boolean, false) then raise exception 'Please answer: %', fld ->> 'label'; end if;
      continue;
    end if;
    if t = 'multi' then
      if jsonb_typeof(v) <> 'array' or exists (select 1 from jsonb_array_elements_text(v) e(x) where not (fld -> 'options') ? e.x) then
        raise exception 'Unknown choice for: %', fld ->> 'label';
      end if;
    elsif jsonb_typeof(v) not in ('string', 'number') then
      raise exception 'Unexpected answer for: %', fld ->> 'label';
    elsif t in ('choice', 'dropdown') and not (fld -> 'options') ? (v #>> '{}') then
      raise exception 'Unknown choice for: %', fld ->> 'label';
    elsif t = 'yesno' and (v #>> '{}') not in ('Yes', 'No') then
      raise exception 'Unexpected answer for: %', fld ->> 'label';
    elsif t in ('scale', 'rating', 'number') and (v #>> '{}') !~ '^-?[0-9]+(\.[0-9]+)?$' then
      raise exception 'A number is needed for: %', fld ->> 'label';
    elsif length(v #>> '{}') > 5000 then
      raise exception 'The answer is too long for: %', fld ->> 'label';
    end if;
    clean := clean || jsonb_build_object(fid, v);
  end loop;

  if already then
    update public.form_responses set answers = clean, updated_at = now()
      where form_id = f.id and respondent_id = me returning id into rid;
    update public.form_respondents set responded_at = now() where form_id = f.id and profile_id = me;
  else
    insert into public.form_responses (form_id, respondent_id, answers)
      values (f.id, case when f.anonymous then null else me end, clean) returning id into rid;
    insert into public.form_respondents (form_id, profile_id) values (f.id, me);
  end if;
  return case when f.anonymous then null else rid end;
end $$;

-- Totals for a form's results page, for whoever the form shares its results with.
create or replace function public.form_results(p_form uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare f public.forms; fld jsonb; fid text; t text; stats jsonb; n int; total int; out jsonb := '{}'::jsonb; me uuid := auth.uid();
begin
  select * into f from public.forms where id = p_form;
  if f.id is null or not app.can_see_form(p_form) then raise exception 'Form not found.'; end if;
  if not app.manages_form(p_form) then
    if f.results_to = 'owners' then raise exception 'Only the owners of this form can see its results.'; end if;
    if f.results_to = 'respondents' and not exists (select 1 from public.form_respondents where form_id = f.id and profile_id = me) then
      raise exception 'The results are shown once you have answered.';
    end if;
  end if;
  select count(*) into total from public.form_responses where form_id = f.id;
  for fld in select * from jsonb_array_elements(f.fields) loop
    fid := fld ->> 'id'; t := fld ->> 'type';
    if t = 'section' then continue; end if;
    select count(*) into n from public.form_responses r where r.form_id = f.id and r.answers ? fid;
    if t = 'multi' then
      select coalesce(jsonb_object_agg(s.x, s.n), '{}'::jsonb) into stats from (
        select e.x, count(*) as n from public.form_responses r
          cross join lateral jsonb_array_elements_text(case when jsonb_typeof(r.answers -> fid) = 'array' then r.answers -> fid else '[]'::jsonb end) e(x)
         where r.form_id = f.id group by e.x) s;
      out := out || jsonb_build_object(fid, jsonb_build_object('answered', n, 'counts', stats));
    elsif t in ('choice', 'dropdown', 'yesno', 'scale', 'rating') then
      select coalesce(jsonb_object_agg(s.x, s.n), '{}'::jsonb) into stats from (
        select r.answers ->> fid as x, count(*) as n from public.form_responses r
         where r.form_id = f.id and r.answers ? fid group by 1) s;
      out := out || jsonb_build_object(fid, jsonb_build_object('answered', n, 'counts', stats));
    elsif t = 'number' then
      select jsonb_build_object('answered', n, 'avg', round(avg((r.answers ->> fid)::numeric), 2), 'min', min((r.answers ->> fid)::numeric), 'max', max((r.answers ->> fid)::numeric))
        into stats from public.form_responses r where r.form_id = f.id and r.answers ? fid;
      out := out || jsonb_build_object(fid, stats);
    else
      out := out || jsonb_build_object(fid, jsonb_build_object('answered', n));
    end if;
  end loop;
  return jsonb_build_object('total', total, 'fields', out);
end $$;

revoke execute on function public.submit_form(uuid, jsonb), public.form_results(uuid) from public, anon;
grant execute on function public.submit_form(uuid, jsonb), public.form_results(uuid) to authenticated;

create trigger audit_forms after insert or delete on public.forms
  for each row execute function app.audit_row();
