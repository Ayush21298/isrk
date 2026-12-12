-- ISRK portal — shared documents with version history.
-- Copyright (c) Ayush Patel. All rights reserved.
--
-- A document belongs to its author (and an optional second owner). Its
-- `editors` setting can open editing to the document's team, or to everyone
-- who can see it. Every change to the title or text keeps the previous
-- version, so nothing is lost when several people work on the same page.

create table public.documents (
  id         uuid primary key default gen_random_uuid(),
  title      text not null check (length(trim(title)) > 0),
  body       text not null default '',
  kind       text not null default 'document' check (kind in ('document', 'template', 'policy', 'guide', 'script', 'report', 'other')),
  folder     text not null default '',
  link_url   text not null default '',
  status     text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  editors    text not null default 'owners' check (editors in ('owners', 'team', 'audience')),
  version    int  not null default 1,
  owner_id   uuid references public.profiles (id) on delete set null,
  team_id    uuid references public.teams (id) on delete cascade,
  min_rank   int  not null default 10,
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now()
);

create table public.document_versions (
  id          uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.documents (id) on delete cascade,
  version     int  not null,
  title       text not null,
  body        text not null,
  saved_by    uuid references public.profiles (id) on delete set null,
  saved_at    timestamptz not null
);
create index document_versions_doc on public.document_versions (document_id, version desc);

create or replace function app.keep_document_version()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.title is distinct from old.title or new.body is distinct from old.body then
    insert into public.document_versions (document_id, version, title, body, saved_by, saved_at)
      values (old.id, old.version, old.title, old.body, coalesce(old.updated_by, old.created_by), old.updated_at);
    new.version := old.version + 1;
    new.updated_by := auth.uid();
    new.updated_at := now();
  end if;
  return new;
end $$;
create trigger documents_version before update on public.documents
  for each row execute function app.keep_document_version();

create or replace function app.can_see_document(p_doc uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.documents d where d.id = p_doc
    and app.can_see(d.min_rank, d.team_id, d.created_by)
    and (d.status <> 'draft' or d.created_by = (select auth.uid()) or d.owner_id = (select auth.uid()) or app.my_rank() >= 60))
$$;
create or replace function app.can_edit_document(p_doc uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select app.my_rank() >= 10 and exists (select 1 from public.documents d where d.id = p_doc
    and (d.created_by = (select auth.uid()) or d.owner_id = (select auth.uid()) or app.my_rank() >= 60
         or (d.status <> 'draft' and d.editors = 'team' and d.team_id is not null and app.in_team(d.team_id) and app.my_rank() >= d.min_rank)
         or (d.status <> 'draft' and d.editors = 'audience' and app.can_see(d.min_rank, d.team_id, d.created_by))))
$$;
-- Only the owners and the leadership may change who can see or edit a document.
create or replace function app.owns_document(p_doc uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select app.my_rank() >= 10 and exists (select 1 from public.documents d where d.id = p_doc
    and (d.created_by = (select auth.uid()) or d.owner_id = (select auth.uid()) or app.my_rank() >= 60))
$$;
create or replace function app.guard_document_settings()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (new.status is distinct from old.status or new.editors is distinct from old.editors or new.min_rank is distinct from old.min_rank
      or new.owner_id is distinct from old.owner_id) and auth.uid() is not null and not app.owns_document(old.id) then
    raise exception 'Only the owners of this document can change its sharing settings.';
  end if;
  return new;
end $$;
create trigger documents_guard before update on public.documents
  for each row execute function app.guard_document_settings();

alter table public.documents enable row level security;
revoke all on public.documents from anon, authenticated;
grant select, delete on public.documents to authenticated;
grant insert (title, body, kind, folder, link_url, status, editors, owner_id, team_id, min_rank) on public.documents to authenticated;
grant update (title, body, kind, folder, link_url, status, editors, owner_id, min_rank) on public.documents to authenticated;
grant all on public.documents to service_role;

create policy documents_read on public.documents for select to authenticated
  using (app.can_see(min_rank, team_id, created_by)
         and (status <> 'draft' or created_by = (select auth.uid()) or owner_id = (select auth.uid()) or app.my_rank() >= 60));
-- Anyone can keep documents for their teams; organisation-wide documents are
-- added by Representatives and above.
create policy documents_add on public.documents for insert to authenticated with check (
  created_by = (select auth.uid())
  and app.can_post_to(min_rank, team_id)
  and (team_id is not null or app.my_rank() >= 50)
);
create policy documents_edit on public.documents for update to authenticated
  using (app.can_edit_document(id)) with check (min_rank <= greatest(app.my_rank(), 10));
create policy documents_remove on public.documents for delete to authenticated
  using (created_by = (select auth.uid()) or app.is_admin());

alter table public.document_versions enable row level security;
revoke all on public.document_versions from anon, authenticated;
grant select on public.document_versions to authenticated;
grant all on public.document_versions to service_role;
create policy document_versions_read on public.document_versions for select to authenticated
  using (app.can_see_document(document_id));

create trigger audit_documents after insert or delete on public.documents
  for each row execute function app.audit_row();
