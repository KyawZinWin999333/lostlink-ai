-- Apply to the existing LostLink schema. Existing rows retain their original location and audience.
begin;

alter table public.reports add column if not exists state text;
alter table public.communities add column if not exists state text, add column if not exists description text;
alter table public.communities drop constraint if exists communities_type_check;
alter table public.communities add constraint communities_type_check check
 (type in ('university','shopping_mall','airport','office','public_transport','event','other','school','company','hospital'));
alter table public.handovers add column if not exists attempts integer not null default 0;
create index if not exists reports_region_idx on public.reports (state, city);

-- Prevent legacy direct writes from skipping the claim review and report audience checks.
-- Original sign-in, report inserts and own-report reads stay available.
drop policy if exists reports_update_own on public.reports;
drop policy if exists claims_insert_by_lost_report_owner on public.claims;
drop policy if exists claims_review_by_finder_or_admin on public.claims;
drop policy if exists community_members_leave_or_admin_delete on public.community_members;
create policy community_members_leave_or_admin_delete on public.community_members for delete to authenticated
using ((user_id=auth.uid() and not exists(select 1 from public.communities ch where ch.id=community_id and ch.created_by=auth.uid())) or private.is_admin());
grant select (created_by) on public.communities to authenticated;

drop policy if exists report_images_insert_for_own_report on public.report_images;
drop policy if exists report_images_delete_own on public.report_images;

-- Photos can be uploaded under a preallocated report UUID before the database transaction.
-- Only a photo linked to a visible report can be downloaded by another user.
drop policy if exists report_images_storage_read_if_report_visible on storage.objects;
create policy report_images_storage_read_if_report_visible on storage.objects for select to authenticated using (
 bucket_id='report-images' and ((storage.foldername(name))[1]=auth.uid()::text or
 exists(select 1 from public.report_images i where i.storage_path=name and private.can_view_report(i.report_id))));
drop policy if exists lostlink_stage_photo on storage.objects;
create policy lostlink_stage_photo on storage.objects for insert to authenticated with check
 (bucket_id='report-images' and (storage.foldername(name))[1]=auth.uid()::text
 and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.jpg$');
drop policy if exists lostlink_clean_staging on storage.objects;
create policy lostlink_clean_staging on storage.objects for delete to authenticated using
 (bucket_id='report-images' and (storage.foldername(name))[1]=auth.uid()::text
 and not exists(select 1 from public.report_images i where i.storage_path=name));

create or replace function private.lostlink_snapshot()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare u uuid := auth.uid(); output jsonb;
begin
 if u is null then raise exception 'Sign in to open LostLink.'; end if;
 with my_channels as (
   select c.*, cm.status as membership from public.communities c
   left join public.community_members cm on cm.community_id=c.id and cm.user_id=u
 ), channels as (
   select c.id,c.name,case when c.type='office' then 'company' else c.type end category,
   coalesce(c.description,'') description,coalesce(c.state,'') state,coalesce(c.city,'') area,
   c.created_by as owner,coalesce(c.created_by=u or c.membership='active',false) joined,
   coalesce(c.membership='pending',false) pending,
   coalesce((select jsonb_agg(m.user_id order by m.joined_at) from public.community_members m
     where c.created_by=u and m.community_id=c.id and m.status='pending'),'[]') requests
   from my_channels c
 ), items as (
   select r.id, r.report_type kind, r.reporter_id as owner, r.title, r.description_original description,
     coalesce(r.location_name,'') location,coalesce(r.city,'') area,coalesce(r.state,'') state,
     case when r.visibility_scope='public' then 'public' else r.community_id::text end scope,
     case r.description_language when 'zh-Hans' then 'zh' when 'ms-MY' then 'ms' else r.description_language end language,
     coalesce(r.category,'') category, (coalesce(r.occurred_at,r.created_at) at time zone 'Asia/Kuala_Lumpur')::date as date,
     r.created_at created, r.updated_at updated,
     case when r.status='returned' then 'returned' when r.status='claim_pending' then 'reserved' else 'open' end status,
     (select i.storage_path from public.report_images i where i.report_id=r.id order by i.is_primary desc,i.created_at limit 1) image,
     d.verification_question question,case when r.reporter_id=u then d.private_clues end clue
   from public.reports r left join public.report_private_details d on d.report_id=r.id
   where r.status<>'closed' and (r.visibility_scope='public' or exists
     (select 1 from channels c where c.id=r.community_id and c.joined))
 ), cases as (
   select c.id, m.lost_report_id lost,m.found_report_id found,c.claimant_id as owner,f.owner finder,
     case when h.status='completed' then 'returned' when c.status='cancelled' then 'rejected' else c.status end status,
     c.proof_text proof,c.created_at created,c.reviewed_at reviewed,h.expires_at expires,h.finder_confirmed_at as "finderAt",
     h.owner_confirmed_at as "ownerAt",d.verification_question question,
     (c.claimant_id<>u and (f.owner=u or exists(select 1 from channels ch where ch.id::text=f.scope and ch.owner=u))) as "canReview",
     case when c.claimant_id<>u and (f.owner=u or exists(select 1 from channels ch where ch.id::text=f.scope and ch.owner=u))
       then d.private_clues end clue
   from public.claims c join public.matches m on m.id=c.match_id join items f on f.id=m.found_report_id
   left join public.report_private_details d on d.report_id=f.id left join public.handovers h on h.claim_id=c.id
   where c.claimant_id=u or f.owner=u or exists(select 1 from channels ch where ch.id::text=f.scope and ch.owner=u)
 ), participants as (
   select u as id union select m.user_id from public.community_members m join my_channels c on c.id=m.community_id
   where c.created_by=u and m.status='pending'
 ), names as (
   select p.id,coalesce(nullif(btrim(pr.full_name),''),'Member '||left(p.id::text,6)) name
   from participants p left join public.profiles pr on pr.id=p.id
 )
 select jsonb_build_object('revision',0,'actor',u,
 'people',coalesce((select jsonb_agg(jsonb_build_object('id',n.id,'name',n.name,'initials',upper(left(n.name,1)))) from names n),'[]'),
 'channels',coalesce((select jsonb_agg(to_jsonb(ch) order by ch.name) from channels ch),'[]'),
 'reports',coalesce((select jsonb_agg(to_jsonb(i) order by i.created desc) from items i),'[]'),
 'claims',coalesce((select jsonb_agg(to_jsonb(c) order by c.created desc) from cases c),'[]'),'matches','[]'::jsonb)
 into output;
 return output;
end $$;

create or replace function public.lostlink_snapshot() returns jsonb language sql stable security invoker set search_path=''
as $$ select private.lostlink_snapshot() $$;

create or replace function private.lostlink_place(a jsonb)
returns void language plpgsql immutable set search_path='' as $$
begin
 if coalesce(a->>'state','') not in ('Johor','Kedah','Kelantan','Melaka','Negeri Sembilan','Pahang','Perak','Perlis','Pulau Pinang','Sabah','Sarawak','Selangor','Terengganu','Kuala Lumpur','Labuan','Putrajaya')
 or length(btrim(coalesce(a->>'area',''))) not between 2 and 80 then raise exception 'Choose a Malaysian state or territory and enter a town or area.'; end if;
end $$;

create or replace function private.lostlink_channel(a jsonb, u uuid)
returns jsonb language plpgsql set search_path='' as $$
declare cid uuid; ch public.communities%rowtype; nm text:=regexp_replace(btrim(a->>'name'),'[[:space:]]+',' ','g');
begin
 if a->>'type'='createChannel' then
   perform private.lostlink_place(a);
   if length(coalesce(nm,'')) not between 3 and 90 or coalesce(a->>'category','') not in ('university','school','company','hospital','other')
      or length(coalesce(a->>'description',''))>360 then raise exception 'Check the channel details.'; end if;
   if exists(select 1 from public.communities where lower(name)=lower(nm) and state=a->>'state') then raise exception 'This channel name already exists in the state.'; end if;
   cid:=gen_random_uuid();
   insert into public.communities(id,slug,name,type,description,state,city,created_by)
   values(cid,'channel-'||cid::text,nm,a->>'category',a->>'description',a->>'state',btrim(a->>'area'),u);
   insert into public.community_members(community_id,user_id,member_role,status) values(cid,u,'manager','active');
   return jsonb_build_object('channel',cid);
 end if;
 select * into ch from public.communities where id=(a->>'channel')::uuid;
 if ch.id is null then raise exception 'Channel unavailable.'; end if;
 if a->>'type'='join' then
   if exists(select 1 from public.community_members where community_id=ch.id and user_id=u and status='suspended') then raise exception 'Membership is suspended.'; end if;
   insert into public.community_members(community_id,user_id,status) values(ch.id,u,'pending')
   on conflict(community_id,user_id) do update set status='pending',member_role='member' where community_members.status='rejected';
 elsif ch.created_by=u and jsonb_typeof(a->'approve')='boolean' then
   update public.community_members set status=case when (a->>'approve')::boolean then 'active' else 'rejected' end
   where community_id=ch.id and user_id=(a->>'user')::uuid and status='pending';
   if not found then raise exception 'Membership request is no longer pending.'; end if;
 else raise exception 'Only the channel owner can review membership.'; end if;
 return '{}';
end $$;

create or replace function private.lostlink_report(a jsonb, u uuid)
returns jsonb language plpgsql set search_path='' as $$
declare rid uuid:=(a->>'id')::uuid; cid uuid; old public.reports%rowtype;
 lang text:=case a->>'language' when 'ms' then 'ms-MY' when 'zh' then 'zh-Hans' else a->>'language' end;
 q text:=nullif(btrim(a->>'question'),''); clue text:=nullif(btrim(a->>'clue'),''); path text:=a->>'imagePath';
begin
 perform private.lostlink_place(a);
 if rid is null or length(btrim(coalesce(a->>'title',''))) not between 2 and 120
 or length(btrim(coalesce(a->>'description',''))) not between 3 and 3000
 or length(btrim(coalesce(a->>'location',''))) not between 2 and 250
 or coalesce(a->>'date','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
 or coalesce(a->>'category','') not in ('wallet','keys','bag','bottle','earbuds','phone','laptop','umbrella','other')
 or length(coalesce(q,''))>220 or length(coalesce(clue,''))>400 then raise exception 'Check the report details.'; end if;
 if a->>'scope' is distinct from 'public' then
   cid:=(a->>'scope')::uuid;
   if cid is null or not private.is_active_member(cid) then raise exception 'Active channel membership is required.'; end if;
 end if;
 if a->>'type'='edit' then
   select * into old from public.reports where id=rid and reporter_id=u for update;
   if old.id is null or old.status not in ('open','matched') or old.updated_at is distinct from (a->>'expected')::timestamptz
     then raise exception 'This report changed. Reopen it before editing.'; end if;
   if exists(select 1 from public.matches m join public.claims c on c.match_id=m.id where rid in (m.lost_report_id,m.found_report_id)
        and (c.status in ('pending','approved') or old.community_id is distinct from cid))
      then raise exception 'A report with a claim cannot be moved or edited during review.'; end if;
   update public.reports set title=btrim(a->>'title'), description_original=btrim(a->>'description'),description_language=lang,
    location_name=btrim(a->>'location'),state=a->>'state',city=btrim(a->>'area'),category=a->>'category',
    occurred_at=((a->>'date')::date+time '12:00') at time zone 'Asia/Kuala_Lumpur',
    visibility_scope=case when cid is null then 'public' else 'community' end,community_id=cid where id=rid;
 else
   insert into public.reports(id,reporter_id,report_type,title,description_original,description_language,location_name,state,city,category,occurred_at,visibility_scope,community_id)
   values (rid,u,a->>'kind',btrim(a->>'title'),btrim(a->>'description'),lang,btrim(a->>'location'),a->>'state',btrim(a->>'area'),
    a->>'category',((a->>'date')::date+time '12:00') at time zone 'Asia/Kuala_Lumpur',case when cid is null then 'public' else 'community' end,cid);
 end if;
 if q is null and clue is null then delete from public.report_private_details where report_id=rid;
 else insert into public.report_private_details(report_id,private_clues,verification_question) values(rid,clue,q)
   on conflict(report_id) do update set private_clues=excluded.private_clues,verification_question=excluded.verification_question; end if;
 if path is not null then
   if path !~ ('^'||u::text||'/'||rid::text||'/[0-9a-f-]{36}\.jpg$') or not exists
       (select 1 from storage.objects o where o.bucket_id='report-images' and o.name=path)
      then raise exception 'The uploaded photo is unavailable.'; end if;
   update public.report_images set is_primary=false where report_id=rid and is_primary;
   insert into public.report_images(report_id,uploaded_by,storage_path,mime_type,is_primary) values(rid,u,path,'image/jpeg',true)
    on conflict(storage_path) do update set is_primary=true;
 end if;
 return jsonb_build_object('report',rid);
end $$;

create or replace function private.lostlink_recovery(a jsonb, u uuid)
returns jsonb language plpgsql set search_path='' as $$
declare act text:=a->>'type'; l public.reports%rowtype; f public.reports%rowtype;
 m public.matches%rowtype; c public.claims%rowtype; h public.handovers%rowtype; token text; is_manager boolean;
begin
 if act='claim' then
   select * into l from public.reports where id=(a->>'lost')::uuid;
   select * into f from public.reports where id=(a->>'found')::uuid;
   if l.id is null or f.id is null or l.reporter_id<>u or f.reporter_id=u or
    l.report_type<>'lost' or f.report_type<>'found' or l.status not in ('open','matched') or f.status not in ('open','matched')
    or l.visibility_scope<>f.visibility_scope or l.community_id is distinct from f.community_id
    or (l.visibility_scope='community' and not private.is_active_member(l.community_id))
    or length(btrim(coalesce(a->>'proof',''))) not between 5 and 1000 then raise exception 'This claim is unavailable, or the ownership details are incomplete.'; end if;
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
 is_manager:=exists(select 1 from public.communities ch where ch.id=f.community_id and ch.created_by=u);
 if c.id is null or (f.visibility_scope='community' and not private.is_active_member(f.community_id)) or (c.claimant_id<>u and f.reporter_id<>u and not is_manager) then raise exception 'Claim unavailable.'; end if;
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
   token:=upper(substr(replace(gen_random_uuid()::text,'-',''),1,12));
   insert into public.handovers(claim_id,code_hash) values(c.id,encode(sha256(convert_to(token,'UTF8')),'hex'))
    on conflict(claim_id) do update set code_hash=excluded.code_hash,expires_at=now()+interval '24 hours',attempts=0,status='pending';
   return jsonb_build_object('code',token);
 elsif act='redeem' and f.reporter_id=u and h.id is not null and h.finder_confirmed_at is null then
   if h.expires_at<=now() or h.attempts>=5 then raise exception 'Ask the owner for a new code.'; end if;
   if encode(sha256(convert_to(upper(regexp_replace(coalesce(a->>'code',''),'[[:space:]-]','','g')),'UTF8')),'hex')<>h.code_hash then
     update public.handovers set attempts=attempts+1 where id=h.id;
     return jsonb_build_object('error','The code did not match.');
   end if;
   update public.handovers set finder_confirmed_at=now(),status='confirmed' where id=h.id;
 elsif act='confirm' and c.claimant_id=u and h.finder_confirmed_at is not null then
   update public.handovers set owner_confirmed_at=now(),completed_at=now(),status='completed' where id=h.id;
   update public.matches set status='recovered' where id=m.id;
   update public.reports set status='returned' where id in (l.id,f.id);
 else raise exception 'This handover action is unavailable.'; end if;
 return '{}';
end $$;

-- A receipt makes a retry safe after an interrupted response. Collection codes are
-- generated again on a retry so no plaintext code is kept in the database.
create table if not exists private.lostlink_receipts (
 actor uuid not null references auth.users(id) on delete cascade, request_id uuid not null,
 fingerprint bytea not null, result jsonb not null, primary key(actor,request_id));
revoke all on private.lostlink_receipts from public,anon,authenticated;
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
 when kind in ('report','edit') then result:=private.lostlink_report(a,u);
 when kind in ('claim','review','issue','redeem','confirm') then result:=private.lostlink_recovery(a,u);
 else raise exception 'Unknown action.';
 end case;
 if kind<>'issue' then insert into private.lostlink_receipts values(u,request_id,fp,result); end if;
 return result;
end $$;
create or replace function public.lostlink_apply(a jsonb) returns jsonb language sql security invoker set search_path=''
as $$ select private.lostlink_apply(a) $$;

revoke all on function private.lostlink_report(jsonb,uuid),private.lostlink_channel(jsonb,uuid),
 private.lostlink_recovery(jsonb,uuid),private.lostlink_place(jsonb) from public,anon,authenticated;
revoke all on function private.lostlink_snapshot(),public.lostlink_snapshot(),
 private.lostlink_apply(jsonb),public.lostlink_apply(jsonb) from public,anon,authenticated;
grant execute on function private.lostlink_snapshot(),public.lostlink_snapshot(),private.lostlink_apply(jsonb),public.lostlink_apply(jsonb) to authenticated;
notify pgrst, 'reload schema';
commit;

-- A successful SQL Editor run displays this result.
select 'LostLink recovery database ready' as result;
