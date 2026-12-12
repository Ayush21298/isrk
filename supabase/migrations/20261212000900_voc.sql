-- ISRK portal — VOC corner (voice of the community).
-- Copyright (c) Ayush Patel. All rights reserved.
--
-- Any approved member can leave a suggestion, report a problem, ask a
-- question or say thank you. An entry is either open to all members or
-- private (seen only by its author and by the Executive Secretary and above).
-- The Executive Secretary and above reply and set its status.

create table public.voc_items (
  id           uuid primary key default gen_random_uuid(),
  kind         text not null default 'suggestion' check (kind in ('suggestion', 'problem', 'question', 'praise')),
  title        text not null check (length(trim(title)) > 0),
  body         text not null default '',
  is_private   boolean not null default false,
  status       text not null default 'new' check (status in ('new', 'under_review', 'planned', 'done', 'declined')),
  response     text not null default '',
  responded_by uuid references public.profiles (id) on delete set null,
  responded_at timestamptz,
  created_by   uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at   timestamptz not null default now()
);
create index voc_items_created on public.voc_items (created_at desc);

alter table public.voc_items enable row level security;
revoke all on public.voc_items from anon, authenticated;
grant all on public.voc_items to service_role;
grant select on public.voc_items to authenticated;
grant insert (kind, title, body, is_private) on public.voc_items to authenticated;
grant update (kind, title, body, is_private) on public.voc_items to authenticated;
grant delete on public.voc_items to authenticated;

create policy voc_read on public.voc_items for select to authenticated using (
  app.my_rank() >= 10 and (not is_private or created_by = (select auth.uid()) or app.my_rank() >= 60)
);
create policy voc_add on public.voc_items for insert to authenticated
  with check (app.my_rank() >= 10 and created_by = (select auth.uid()));
-- The author can reword or remove an entry until somebody has picked it up.
create policy voc_edit on public.voc_items for update to authenticated
  using (created_by = (select auth.uid()) and status = 'new')
  with check (created_by = (select auth.uid()) and status = 'new');
create policy voc_remove on public.voc_items for delete to authenticated
  using ((created_by = (select auth.uid()) and status = 'new') or app.is_admin());

-- "I agree": one per member per entry, so that common requests stand out.
create table public.voc_support (
  item_id    uuid not null references public.voc_items (id) on delete cascade,
  profile_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (item_id, profile_id)
);
alter table public.voc_support enable row level security;
revoke all on public.voc_support from anon, authenticated;
grant all on public.voc_support to service_role;
grant select, delete on public.voc_support to authenticated;
grant insert (item_id) on public.voc_support to authenticated;

create policy voc_support_read on public.voc_support for select to authenticated using (
  exists (select 1 from public.voc_items v where v.id = item_id)   -- only for entries the reader can see
);
create policy voc_support_add on public.voc_support for insert to authenticated with check (
  app.my_rank() >= 10 and profile_id = (select auth.uid())
  and exists (select 1 from public.voc_items v where v.id = item_id)
);
create policy voc_support_remove on public.voc_support for delete to authenticated
  using (profile_id = (select auth.uid()));

-- Reply to an entry and move it along.
create or replace function public.respond_voc(p_item uuid, p_status text, p_response text default '')
returns void language plpgsql security definer set search_path = '' as $$
declare v public.voc_items;
begin
  if app.my_rank() < 60 then raise exception 'Only the Executive Secretary and above can reply here.'; end if;
  if p_status not in ('new', 'under_review', 'planned', 'done', 'declined') then raise exception 'Unknown status.'; end if;
  select * into v from public.voc_items where id = p_item;
  if not found then raise exception 'Entry not found.'; end if;
  update public.voc_items
     set status = p_status, response = coalesce(p_response, ''),
         responded_by = (select auth.uid()), responded_at = now()
   where id = p_item;
  perform app.audit('responded', 'voc_items', p_item::text, v.title || ' -> ' || p_status);
end $$;
revoke execute on function public.respond_voc(uuid, text, text) from public, anon;
grant execute on function public.respond_voc(uuid, text, text) to authenticated;

create trigger audit_voc_items after insert or delete on public.voc_items
  for each row execute function app.audit_row();
