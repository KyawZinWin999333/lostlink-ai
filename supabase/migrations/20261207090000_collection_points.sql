begin;

-- Maintained by the project operator after the organisation agrees to receive items.
-- A NULL community_id denotes a public board counter.
create table private.collection_points (
  id uuid primary key default gen_random_uuid(),
  community_id uuid references public.communities(id) on delete cascade,
  staff_id uuid not null references auth.users(id),
  name text not null, address text not null, hours text not null,
  state text not null, town text not null, enabled boolean not null default true
);
create unique index collection_point_per_channel on private.collection_points(community_id) where community_id is not null;
create table private.collection_custody (
  found_id uuid primary key references public.reports(id) on delete cascade,
  point_id uuid not null references private.collection_points(id),
  received_at timestamptz, received_by uuid references auth.users(id),
  released_at timestamptz, released_by uuid references auth.users(id)
);
create table private.collection_meetings (
  claim_id uuid primary key references public.claims(id) on delete cascade,
  proposal uuid not null default gen_random_uuid(), proposed_by uuid not null references auth.users(id),
  place text not null, meet_at timestamptz not null, agreed_at timestamptz
);
revoke all on private.collection_points, private.collection_custody, private.collection_meetings from public,anon,authenticated;

create function private.lostlink_pickup_action(a jsonb,u uuid) returns jsonb
language plpgsql set search_path='' as $$
declare
  act text:=a->>'type'; r public.reports%rowtype; c public.claims%rowtype;
  p private.collection_points%rowtype; custody private.collection_custody%rowtype;
  meeting private.collection_meetings%rowtype; place text; moment timestamptz;
begin
  if act in ('proposeMeeting','acceptMeeting') then
    select * into c from public.claims where id=(a->>'id')::uuid;
    select x.* into r from public.matches m join public.reports x on x.id=m.found_report_id where m.id=c.match_id;
    if c.id is null or c.status<>'approved' or u not in (r.reporter_id,c.claimant_id)
      or (r.community_id is not null and not private.is_active_member(r.community_id))
      or exists(select 1 from private.collection_custody where found_id=r.id)
      or exists(select 1 from public.handovers where claim_id=c.id and finder_confirmed_at is not null)
    then raise exception 'Direct handover is unavailable.'; end if;
    if act='proposeMeeting' then
      place:=btrim(a->>'place'); moment:=(a->>'when')::timestamptz;
      if coalesce(length(place),0) not between 3 and 200 or moment is null or moment<=now()
        or moment>now()+interval '1 year' then raise exception 'Choose a meeting place and a future time within one year.'; end if;
      insert into private.collection_meetings(claim_id,proposed_by,place,meet_at) values(c.id,u,place,moment)
        on conflict(claim_id) do update set proposal=gen_random_uuid(),proposed_by=u,place=excluded.place,meet_at=excluded.meet_at,agreed_at=null;
      -- A code issued for an earlier arrangement should no longer work.
      update public.handovers set expires_at=now() where claim_id=c.id and finder_confirmed_at is null;
    else
      update private.collection_meetings set agreed_at=now() where claim_id=c.id and proposed_by<>u
        and proposal=(a->>'proposal')::uuid and agreed_at is null and meet_at>now();
      if not found then raise exception 'This meeting has changed or cannot be accepted.'; end if;
    end if;
    return '{}';
  end if;
  select * into r from public.reports where id=(a->>'found')::uuid;
  if r.id is null or r.report_type<>'found' or r.status not in ('open','matched','claim_pending')
    or (r.community_id is not null and not private.is_active_member(r.community_id))
  then raise exception 'This item is unavailable.'; end if;
  select * into custody from private.collection_custody where found_id=r.id;
  if act='receiveDropoff' then
    select * into p from private.collection_points where id=custody.point_id;
    if p.id is null or u<>p.staff_id or custody.received_at is not null or custody.point_id is distinct from (a->>'point')::uuid
    then raise exception 'Only assigned counter staff can receive this drop-off.'; end if;
    update private.collection_custody set received_at=now(),received_by=u where found_id=r.id;
  else
    if r.reporter_id<>u or custody.received_at is not null then raise exception 'Only the finder can change an unreceived drop-off.'; end if;
    if exists(select 1 from public.matches m join public.claims c1 on c1.match_id=m.id
        where m.found_report_id=r.id and c1.status='approved' and
        (exists(select 1 from private.collection_meetings where claim_id=c1.id)
         or exists(select 1 from public.handovers where claim_id=c1.id)))
    then raise exception 'A handover is already arranged.'; end if;
    if act='chooseCounter' then
      select * into p from private.collection_points where id=(a->>'point')::uuid and enabled
        and community_id is not distinct from r.community_id and state=r.state;
      if p.id is null or p.staff_id=u or exists(select 1 from public.matches m join public.claims c2 on c2.match_id=m.id
         where m.found_report_id=r.id and c2.claimant_id=p.staff_id and c2.status in ('pending','approved'))
      then raise exception 'Choose an available counter with independent staff.'; end if;
      insert into private.collection_custody(found_id,point_id) values(r.id,p.id)
        on conflict(found_id) do update set point_id=excluded.point_id;
    elsif act='cancelDropoff' then
      delete from private.collection_custody where found_id=r.id;
    else raise exception 'Unknown pickup action.'; end if;
  end if;
  return '{}';
end $$;

create function private.lostlink_pickup_snapshot() returns jsonb
language sql stable security definer set search_path='' as $$
with who as (select auth.uid() as u), points as (
  select p.id,p.name,p.address,p.hours,p.state,p.town,
    coalesce(p.community_id::text,'public') as scope, p.staff_id=who.u as staff,p.enabled
  from private.collection_points p,who where who.u is not null and
    (p.community_id is null or private.is_active_member(p.community_id))
), drops as (
  select d.found_id as found,d.point_id as point,d.received_at as received,d.released_at as released,
    case when p.staff and d.received_at is not null and d.released_at is null then c.id end as "releaseClaim"
  from private.collection_custody d join points p on p.id=d.point_id
  join public.reports r on r.id=d.found_id cross join who
  left join lateral (select c1.id,c1.claimant_id from public.claims c1 join public.matches m on m.id=c1.match_id
      where m.found_report_id=d.found_id and c1.status='approved' limit 1) c on true
  where p.staff or r.reporter_id=who.u or c.claimant_id=who.u
), meetings as (
  select v.claim_id as claim,v.place,v.meet_at as "when",v.proposed_by as proposer,v.proposal,v.agreed_at as agreed
  from private.collection_meetings v join public.claims c on c.id=v.claim_id join public.matches m on m.id=c.match_id
  join public.reports r on r.id=m.found_report_id cross join who
  where who.u in (c.claimant_id,r.reporter_id) and (r.community_id is null or private.is_active_member(r.community_id))
)
select jsonb_build_object('points',coalesce((select jsonb_agg(to_jsonb(p) order by p.name) from points p),'[]'),
  'pickups',coalesce((select jsonb_agg(to_jsonb(d)) from drops d),'[]'),
  'meetings',coalesce((select jsonb_agg(to_jsonb(v)) from meetings v),'[]'))
$$;
create or replace function public.lostlink_snapshot() returns jsonb language sql stable security invoker set search_path=''
as $$ select private.lostlink_snapshot() || private.lostlink_pickup_snapshot() $$;
revoke all on function private.lostlink_pickup_action(jsonb,uuid),private.lostlink_pickup_snapshot() from public,anon,authenticated;
grant execute on function private.lostlink_pickup_snapshot() to authenticated;

create or replace function private.lostlink_recovery(a jsonb, u uuid)
returns jsonb language plpgsql set search_path='' as $$
declare act text:=a->>'type'; l public.reports%rowtype; f public.reports%rowtype;
 m public.matches%rowtype; c public.claims%rowtype; h public.handovers%rowtype; token text; is_manager boolean; cust private.collection_custody%rowtype; staff uuid;
begin
 if act='claim' then
   select * into l from public.reports where id=(a->>'lost')::uuid;
   select * into f from public.reports where id=(a->>'found')::uuid;
   if l.id is null or f.id is null or l.reporter_id<>u or f.reporter_id=u or
    l.report_type<>'lost' or f.report_type<>'found' or l.status not in ('open','matched') or f.status not in ('open','matched')
    or l.visibility_scope<>f.visibility_scope or l.community_id is distinct from f.community_id
    or (l.visibility_scope='community' and not private.is_active_member(l.community_id))
    or length(btrim(coalesce(a->>'proof',''))) not between 5 and 1000 then raise exception 'This claim is unavailable, or the ownership details are incomplete.'; end if;
   if exists(select 1 from private.collection_custody d join private.collection_points p on p.id=d.point_id
       where d.found_id=f.id and p.staff_id=u) then raise exception 'Assigned staff cannot claim this item.'; end if;
   if coalesce(jsonb_typeof(a->'score'),'')<>'number' or (a->>'score')::int not between 62 and 100 or
      coalesce(jsonb_typeof(a->'reasons'),'')<>'array' or length((a->'reasons')::text)>256
      then raise exception 'Choose a suggested match.'; end if;
   insert into public.matches(lost_report_id,found_report_id,match_score,match_reasons)
    values (l.id,f.id,(a->>'score')::int,coalesce(a->'reasons','[]')) on conflict(lost_report_id,found_report_id) do nothing;
   select * into m from public.matches where lost_report_id=l.id and found_report_id=f.id;
   insert into public.claims(match_id,claimant_id,proof_text) values(m.id,u,btrim(a->>'proof'))
    on conflict(match_id,claimant_id) do update set proof_text=excluded.proof_text,status='pending',reviewed_by=null,reviewed_at=null
    where claims.status in ('rejected','cancelled') returning * into c;
   if c.id is null then raise exception 'A claim for this pair already exists.'; end if;
   return jsonb_build_object('claim',c.id);
 end if;
 select * into c from public.claims where id=(a->>'id')::uuid for update;
 select * into m from public.matches where id=c.match_id;
 select * into f from public.reports where id=m.found_report_id;
 select * into l from public.reports where id=m.lost_report_id;
 select * into cust from private.collection_custody where found_id=f.id;
 select staff_id into staff from private.collection_points where id=cust.point_id;
 is_manager:=exists(select 1 from public.communities ch where ch.id=f.community_id and ch.created_by=u);
 if c.id is null or (f.visibility_scope='community' and not private.is_active_member(f.community_id)) or (c.claimant_id<>u and f.reporter_id<>u and not is_manager and not (act='redeem' and coalesce(staff=u,false))) then raise exception 'Claim unavailable.'; end if;
 if act='review' then
   if c.claimant_id=u or (u<>f.reporter_id and not is_manager) or c.status<>'pending' or jsonb_typeof(a->'approve') is distinct from 'boolean'
     then raise exception 'This claim cannot be reviewed.'; end if;
   if (a->>'approve')::boolean then
     if l.status not in ('open','matched') or f.status not in ('open','matched') then raise exception 'One item is already reserved.'; end if;
     update public.claims set status='approved',reviewed_by=u,reviewed_at=now() where id=c.id;
     update public.matches set status='claim_pending' where id=m.id;
     update public.reports set status='claim_pending' where id in (l.id,f.id);
     update public.claims other set status='rejected',reviewed_by=u,reviewed_at=now()
       from public.matches om where other.match_id=om.id and other.id<>c.id and other.status='pending'
       and (om.lost_report_id=l.id or om.found_report_id=f.id);
   else update public.claims set status='rejected',reviewed_by=u,reviewed_at=now() where id=c.id; end if;
   return '{}';
 end if;
 select * into h from public.handovers where claim_id=c.id for update;
 if c.status<>'approved' or h.status='completed' then raise exception 'An approved, open handover is required.'; end if;
 if act='issue' and c.claimant_id=u and h.finder_confirmed_at is null then
   if cust.found_id is not null and cust.received_at is null then raise exception 'Wait for staff to receive the item.'; end if;
   if cust.found_id is null and (exists(select 1 from private.collection_meetings where claim_id=c.id and agreed_at is null)
     or (h.id is null and not exists(select 1 from private.collection_meetings where claim_id=c.id and agreed_at is not null)))
     then raise exception 'Agree on a meeting place and time first.'; end if;
   token:=upper(substr(replace(gen_random_uuid()::text,'-',''),1,12));
   insert into public.handovers(claim_id,code_hash) values(c.id,encode(sha256(convert_to(token,'UTF8')),'hex'))
    on conflict(claim_id) do update set code_hash=excluded.code_hash,expires_at=now()+interval '24 hours',attempts=0,status='pending';
   return jsonb_build_object('code',token);
 elsif act='redeem' and u<>c.claimant_id and ((cust.found_id is null and f.reporter_id=u)
     or (cust.received_at is not null and cust.released_at is null and staff=u)) and h.id is not null and h.finder_confirmed_at is null then
   if h.expires_at<=now() or h.attempts>=5 then raise exception 'Ask the owner for a new code.'; end if;
   if encode(sha256(convert_to(upper(regexp_replace(coalesce(a->>'code',''),'[[:space:]-]','','g')),'UTF8')),'hex')<>h.code_hash then
     update public.handovers set attempts=attempts+1 where id=h.id;
     return jsonb_build_object('error','The code did not match.');
   end if;
   update private.collection_custody set released_at=now(),released_by=u where found_id=f.id;
   update public.handovers set finder_confirmed_at=now(),status='confirmed' where id=h.id;
 elsif act='confirm' and c.claimant_id=u and h.finder_confirmed_at is not null then
   update public.handovers set owner_confirmed_at=now(),completed_at=now(),status='completed' where id=h.id;
   update public.matches set status='recovered' where id=m.id;
   update public.reports set status='returned' where id in (l.id,f.id);
 else raise exception 'This handover action is unavailable.'; end if;
 return '{}';
end $$;


create or replace function private.lostlink_apply(a jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); kind text:=a->>'type'; result jsonb; receipt private.lostlink_receipts%rowtype;
 request_id uuid:=(a->>'requestId')::uuid; fp bytea:=sha256(convert_to(a::text,'UTF8'));
begin
 if u is null or request_id is null then raise exception 'Sign in and retry.'; end if;
 -- Serialize membership decisions and claims that can reserve the same item across channels.
 perform pg_advisory_xact_lock(1789249065);
 select * into receipt from private.lostlink_receipts t where t.actor=u and t.request_id=(a->>'requestId')::uuid;
 if found then
   if receipt.fingerprint<>fp then raise exception 'This request has already been used.'; end if;
   return receipt.result;
 end if;
 case
 when kind in ('createChannel','join','admit') then result:=private.lostlink_channel(a,u);
 when kind in ('chooseCounter','receiveDropoff','cancelDropoff','proposeMeeting','acceptMeeting') then result:=private.lostlink_pickup_action(a,u);
 when kind='edit' and exists(select 1 from private.collection_custody where found_id=(a->>'id')::uuid)
   then raise exception 'Cancel the counter drop-off before editing this item.';
 when kind in ('report','edit') then
   result:=private.lostlink_report(a,u);
   if kind='report' and nullif(a->>'point','') is not null then
     perform private.lostlink_pickup_action(jsonb_build_object('type','chooseCounter','found',result->>'report','point',a->>'point'),u);
   end if;
 when kind in ('claim','review','issue','redeem','confirm') then result:=private.lostlink_recovery(a,u);
 else raise exception 'Unknown action.';
 end case;
 if kind<>'issue' then insert into private.lostlink_receipts values(u,request_id,fp,result); end if;
 return result;
end $$;

notify pgrst, 'reload schema';
commit;
