-- An active Recovery desk match is one in-app notification. The reports persist
-- while the owner is offline. Only opening a pair needs a separate stored event.
create table private.match_notification_reads (
  recipient uuid not null references auth.users(id) on delete cascade,
  lost_id uuid not null references public.reports(id) on delete cascade,
  found_id uuid not null references public.reports(id) on delete cascade,
  opened_at timestamptz not null default now(),
  primary key (recipient,lost_id,found_id)
);
create index match_reads_lost on private.match_notification_reads(lost_id);
create index match_reads_found on private.match_notification_reads(found_id);
alter table private.match_notification_reads enable row level security;
revoke all on private.match_notification_reads from public,anon,authenticated;

create function private.lostlink_open_match(p_lost uuid,p_found uuid)
returns void language plpgsql security definer set search_path='' as $$
declare viewer uuid := auth.uid();
begin
  if viewer is null or not exists (
    select 1 from public.reports l join public.reports f on f.id=p_found
    where l.id=p_lost and l.reporter_id=viewer and f.reporter_id<>viewer
      and l.report_type='lost' and f.report_type='found'
      and l.status in ('open','matched') and f.status in ('open','matched')
      and l.visibility_scope=f.visibility_scope and l.community_id is not distinct from f.community_id
      and (l.visibility_scope='public' or private.is_active_member(l.community_id))
  ) then raise exception 'This match is unavailable.'; end if;
  insert into private.match_notification_reads(recipient,lost_id,found_id)
  values(viewer,p_lost,p_found) on conflict do nothing;
end $$;
create function public.lostlink_open_match(p_lost uuid,p_found uuid)
returns void language sql security invoker set search_path='' as $$
  select private.lostlink_open_match(p_lost,p_found)
$$;

create function private.lostlink_opened_matches()
returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(n.lost_id::text||'/'||n.found_id::text),'[]'::jsonb)
  from private.match_notification_reads n
  join public.reports l on l.id=n.lost_id join public.reports f on f.id=n.found_id
  where n.recipient=auth.uid() and l.reporter_id=n.recipient
    and l.status in ('open','matched') and f.status in ('open','matched')
    and l.visibility_scope=f.visibility_scope and l.community_id is not distinct from f.community_id
    and (l.visibility_scope='public' or private.is_active_member(l.community_id))
$$;
revoke all on function public.lostlink_open_match(uuid,uuid), private.lostlink_open_match(uuid,uuid),
  private.lostlink_opened_matches() from public,anon,authenticated;
grant execute on function public.lostlink_open_match(uuid,uuid), private.lostlink_open_match(uuid,uuid),
  private.lostlink_opened_matches() to authenticated;

create or replace function public.lostlink_snapshot() returns jsonb language sql stable security invoker set search_path=''
as $$ select private.lostlink_snapshot() || private.lostlink_pickup_snapshot() || private.lostlink_contact_snapshot()
          || jsonb_build_object('openedMatches',private.lostlink_opened_matches()) $$;
notify pgrst, 'reload schema';
