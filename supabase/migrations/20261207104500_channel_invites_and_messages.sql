begin;

create table private.channel_invites (
  channel_id uuid primary key references public.communities(id) on delete cascade,
  token uuid default gen_random_uuid(),
  expires_at timestamptz not null default (now() + interval '7 days')
);
create table private.claim_messages (
  id uuid primary key default gen_random_uuid(),
  claim_id uuid not null references public.claims(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade,
  body text not null check(length(btrim(body)) between 1 and 1000),
  sent_at timestamptz not null default now()
);
create index claim_messages_thread on private.claim_messages(claim_id,sent_at);
revoke all on private.channel_invites, private.claim_messages from public, anon, authenticated;
insert into private.channel_invites(channel_id) select id from public.communities where created_by is not null;

-- Owner-managed channels accept requests only through the invitation-checked RPC.
drop policy if exists community_members_request_join on public.community_members;
create policy community_members_request_join on public.community_members for insert to authenticated with check (
  user_id=(select auth.uid()) and member_role='member' and status='pending' and exists(
    select 1 from public.communities ch where ch.id=community_members.community_id and ch.created_by is null));

create function private.lostlink_invitation(a jsonb,u uuid) returns jsonb
language plpgsql set search_path='' as $$
declare cid uuid:=(a->>'channel')::uuid; ch public.communities%rowtype; result jsonb; inv private.channel_invites%rowtype;
begin
  if a->>'type'='createChannel' then
    result:=private.lostlink_channel(a,u);
    insert into private.channel_invites(channel_id) values ((result->>'channel')::uuid);
    return result;
  end if;
  select * into ch from public.communities where id=cid;
  if ch.id is null then raise exception 'Channel unavailable.'; end if;
  if a->>'type'='join' then
    if ch.created_by is not null then
      select * into inv from private.channel_invites where channel_id=cid;
      if inv.token is null or inv.token::text is distinct from a->>'invite' or inv.expires_at<=now()
        then raise exception 'This invitation is unavailable. Ask the channel owner for a new link.'; end if;
    end if;
    return private.lostlink_channel(a,u);
  end if;
  if ch.created_by is distinct from u then raise exception 'Only the channel owner can manage invitations.'; end if;
  if a->>'type'='renewInvite' then
    insert into private.channel_invites(channel_id) values(cid) on conflict(channel_id)
      do update set token=gen_random_uuid(),expires_at=now()+interval '7 days';
  elsif a->>'type'='revokeInvite' then
    update private.channel_invites set token=null where channel_id=cid;
  else raise exception 'Unknown invitation action.'; end if;
  return '{}';
end $$;

create function private.lostlink_contact(a jsonb,u uuid) returns jsonb
language plpgsql set search_path='' as $$
declare msg text:=btrim(a->>'body'); cid uuid:=(a->>'id')::uuid;
begin
  if msg is null or length(msg) not between 1 and 1000 then raise exception 'Enter a message of 1–1000 characters.'; end if;
  if not exists(select 1 from public.claims c join public.matches m on m.id=c.match_id
    join public.reports r on r.id=m.found_report_id where c.id=cid and c.status in ('pending','approved')
    and u in(c.claimant_id,r.reporter_id) and (r.community_id is null or private.is_active_member(r.community_id))
    and not exists(select 1 from public.handovers h where h.claim_id=c.id and h.completed_at is not null))
    then raise exception 'This conversation is unavailable.'; end if;
  insert into private.claim_messages(claim_id,sender_id,body) values(cid,u,msg);
  return '{}';
end $$;

create function private.lostlink_contact_snapshot() returns jsonb language sql stable security definer set search_path='' as $$
select jsonb_build_object(
  'invites',coalesce((select jsonb_object_agg(i.channel_id,jsonb_build_object('token',i.token,'expires',i.expires_at))
    from private.channel_invites i join public.communities ch on ch.id=i.channel_id where ch.created_by=auth.uid()),'{}'),
  'messages',coalesce((select jsonb_agg(jsonb_build_object('id',v.id,'claim',v.claim_id,'sender',v.sender_id,
      'body',v.body,'sent',v.sent_at) order by v.sent_at,v.id)
    from private.claim_messages v join public.claims c on c.id=v.claim_id join public.matches m on m.id=c.match_id
    join public.reports r on r.id=m.found_report_id where auth.uid() in(c.claimant_id,r.reporter_id)
    and (r.community_id is null or private.is_active_member(r.community_id))),'[]'))
$$;
revoke all on function private.lostlink_contact(jsonb,uuid),private.lostlink_invitation(jsonb,uuid),private.lostlink_contact_snapshot() from public,anon,authenticated;
grant execute on function private.lostlink_contact_snapshot() to authenticated;
create or replace function public.lostlink_snapshot() returns jsonb language sql stable security invoker set search_path=''
as $$ select private.lostlink_snapshot() || private.lostlink_pickup_snapshot() || private.lostlink_contact_snapshot() $$;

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
 when kind in ('createChannel','join','renewInvite','revokeInvite') then result:=private.lostlink_invitation(a,u);
 when kind='message' then result:=private.lostlink_contact(a,u);
 when kind='claim' then
   result:=private.lostlink_recovery(a,u);
   if nullif(btrim(a->>'message'),'') is not null then
     perform private.lostlink_contact(jsonb_build_object('id',result->>'claim','body',a->>'message'),u);
   end if;
 when kind='admit' then result:=private.lostlink_channel(a,u);
 when kind in ('chooseCounter','receiveDropoff','cancelDropoff','proposeMeeting','acceptMeeting') then result:=private.lostlink_pickup_action(a,u);
 when kind='edit' and exists(select 1 from private.collection_custody where found_id=(a->>'id')::uuid)
   then raise exception 'Cancel the counter drop-off before editing this item.';
 when kind in ('report','edit') then
   result:=private.lostlink_report(a,u);
   if kind='report' and nullif(a->>'point','') is not null then
     perform private.lostlink_pickup_action(jsonb_build_object('type','chooseCounter','found',result->>'report','point',a->>'point'),u);
   end if;
 when kind in ('review','issue','redeem','confirm') then result:=private.lostlink_recovery(a,u);
 else raise exception 'Unknown action.';
 end case;
 if kind<>'issue' then insert into private.lostlink_receipts values(u,request_id,fp,result); end if;
 return result;
end $$;

notify pgrst, 'reload schema';
commit;
