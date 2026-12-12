-- ISRK portal — comments on the newer record types, and a log of data exports.
-- Copyright (c) Ayush Patel. All rights reserved.

alter table public.comments drop constraint comments_entity_check;
alter table public.comments add constraint comments_entity_check
  check (entity in ('discussion', 'decision', 'request', 'event', 'milestone', 'meeting', 'document', 'program'));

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
    when 'meeting' then app.can_see_meeting(p_id)
    when 'document' then app.can_see_document(p_id)
    when 'program' then app.can_see_program(p_id)
    else false end
$$;

-- Exporting the organisation's data is for admins and superadmins, and every
-- export is written to the activity log. The portal calls this before it
-- builds a file; it refuses anyone else.
create or replace function public.log_export(p_format text, p_sections text[])
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not app.is_admin() then raise exception 'Only admins can export the organisation''s data.'; end if;
  if p_format not in ('xlsx', 'csv', 'json', 'print') then raise exception 'Unknown export format.'; end if;
  perform app.audit('export', 'organisation', null,
    upper(p_format) || ': ' || left(array_to_string(coalesce(p_sections, '{}'), ', '), 400));
end $$;
revoke execute on function public.log_export(text, text[]) from public, anon;
grant execute on function public.log_export(text, text[]) to authenticated;
