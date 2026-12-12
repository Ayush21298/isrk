-- ISRK portal — member photos.
-- Copyright (c) Ayush Patel. All rights reserved.
--
-- One small square photo per member, kept in file storage as "<member id>.jpg"
-- (the portal resizes it in the browser before upload). A member manages their
-- own photo; any admin can replace or remove anybody's. The bucket is public,
-- so a photo can be shown with a plain link: anyone who has the link can view
-- it, the same as any image on a website.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 524288, array['image/jpeg'])
on conflict (id) do update
  set public = excluded.public, file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create policy avatars_read on storage.objects for select to authenticated
  using (bucket_id = 'avatars');
create policy avatars_add on storage.objects for insert to authenticated with check (
  bucket_id = 'avatars' and app.my_rank() >= 10
  and (name = (select auth.uid())::text || '.jpg' or app.is_admin())
);
create policy avatars_change on storage.objects for update to authenticated using (
  bucket_id = 'avatars' and app.my_rank() >= 10
  and (name = (select auth.uid())::text || '.jpg' or app.is_admin())
) with check (
  bucket_id = 'avatars' and app.my_rank() >= 10
  and (name = (select auth.uid())::text || '.jpg' or app.is_admin())
);
create policy avatars_remove on storage.objects for delete to authenticated using (
  bucket_id = 'avatars' and app.my_rank() >= 10
  and (name = (select auth.uid())::text || '.jpg' or app.is_admin())
);

-- When the photo last changed (null = no photo). Set only through the function
-- below, so that one member cannot mark a photo on somebody else's profile.
alter table public.profiles add column photo_at timestamptz;
grant select (photo_at) on public.profiles to authenticated;

create or replace function public.set_member_photo(p_member uuid, p_has_photo boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare t public.profiles; me uuid := (select auth.uid());
begin
  if app.my_rank() < 10 then raise exception 'Only approved members can do this.'; end if;
  if p_member <> me and not app.is_admin() then
    raise exception 'Only admins can change another member''s photo.';
  end if;
  select * into t from public.profiles where id = p_member;
  if not found then raise exception 'Member not found.'; end if;
  update public.profiles set photo_at = case when p_has_photo then now() else null end where id = p_member;
  if p_member <> me then
    perform app.audit(case when p_has_photo then 'set_photo' else 'remove_photo' end, 'profiles', p_member::text, t.full_name);
  end if;
end $$;
revoke execute on function public.set_member_photo(uuid, boolean) from public, anon;
grant execute on function public.set_member_photo(uuid, boolean) to authenticated;
