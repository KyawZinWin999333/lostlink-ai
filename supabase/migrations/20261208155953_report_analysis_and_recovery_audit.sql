-- Use the same defaults as the sign-up trigger for accounts created before it.
insert into public.profiles (id, full_name, preferred_language, role)
select u.id, coalesce(nullif(u.raw_user_meta_data->>'full_name',''), nullif(u.raw_user_meta_data->>'name','')),
       case when u.raw_user_meta_data->>'preferred_language' in ('en','ms-MY','zh-Hans')
         then u.raw_user_meta_data->>'preferred_language' else 'en' end, 'user'
from auth.users u
where u.deleted_at is null and not exists (select 1 from public.profiles p where p.id=u.id)
on conflict (id) do nothing;

-- Only public-facing item fields feed this deterministic text analysis.
create function private.store_report_analysis(r public.reports)
returns void language plpgsql set search_path = '' as $$
declare
  description text := btrim(regexp_replace(lower(r.description_original), '[[:space:]]+', ' ', 'g'));
  words text := lower(r.title) || ' ' || description;
  category_hint text;
  language_hint text;
  colour_tags jsonb;
begin
  -- Multiple item types or languages can occur in one description. Leave an
  -- ambiguous inference empty and preserve the report's chosen category.
  select case when count(*)=1 then min(label) end into category_hint
  from (values
    ('wallet',  '\m(wallet|dompet|purse)\M|钱包|皮夹|钱夹'),
    ('keys',    '\m(keys?|kunci|keyring)\M|钥匙'),
    ('bag',     '\m(bag|beg|backpack|handbag|tote)\M|手提袋|帆布袋|背包|书包'),
    ('bottle',  '\m(bottle|botol|thermos|tumbler)\M|水瓶|水壶|保温杯'),
    ('earbuds', '\m(earbuds|earphones|headphones|fon telinga)\M|耳机|耳塞'),
    ('phone',   '\m(phone|smartphone|iphone|telefon)\M|手机'),
    ('laptop',  '\m(laptop|macbook|komputer riba)\M|笔记本电脑|手提电脑'),
    ('umbrella','\m(umbrella|payung)\M|雨伞|折叠伞')
  ) hints(label, pattern) where words ~ pattern;

  select case when count(*)=1 then min(label) end into language_hint
  from (values
    ('en',    '\m(my|the|found|lost|wallet|bottle|umbrella|keys|backpack)\M'),
    ('ms-MY', '\m(saya|yang|hilang|dijumpai|terjumpa|dompet|botol|payung|kunci|beg)\M'),
    ('zh',    '我的|发现|找到|遗失|丢失|钱包|水瓶|雨伞|钥匙|耳机|背包|手机|电脑')
  ) hints(label, pattern) where description ~ pattern;

  select coalesce(jsonb_agg(label order by label), '[]'::jsonb) into colour_tags
  from (values
    ('black', '\m(black|hitam)\M|黑色'), ('white','\m(white|putih)\M|白色'),
    ('blue', '\m(blue|biru)\M|蓝色'), ('green','\m(green|hijau)\M|绿色'),
    ('red', '\m(red|merah(?![[:space:]]+jambu))\M|红色'), ('pink','\m(pink|merah[[:space:]]+jambu)\M|粉色'),
    ('yellow','\m(yellow|kuning)\M|黄色'), ('brown','\m(brown|coklat)\M|棕色'),
    ('grey','\m(grey|gray|kelabu)\M|灰色'), ('silver','\m(silver|perak)\M|银色'),
    ('cream','\m(cream|ivory|krim)\M|米色')
  ) hints(label, pattern) where words ~ pattern;

  insert into public.report_ai_analysis as a
    (report_id,provider,model,detected_language,normalized_description,attributes,analysis_status,analyzed_at)
  values (r.id,'lostlink-local','report-text-rules-v1',language_hint,description,
    jsonb_strip_nulls(jsonb_build_object('category',coalesce(nullif(r.category,''),category_hint),
      'inferred_category',category_hint,'declared_language',r.description_language,'colours',colour_tags)),
    'completed',now())
  on conflict (report_id) do update set
    provider=excluded.provider, model=excluded.model, detected_language=excluded.detected_language,
    normalized_description=excluded.normalized_description, attributes=excluded.attributes,
    analysis_status=excluded.analysis_status, confidence=null, analyzed_at=excluded.analyzed_at
  where a.provider='lostlink-local' or (a.provider is null and a.analysis_status='pending');
end $$;

create function private.analyze_changed_report()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op='UPDATE' then
    if (new.title,new.description_original,new.category,new.description_language) is not distinct from
       (old.title,old.description_original,old.category,old.description_language) then return null; end if;
  end if;
  perform private.store_report_analysis(new);
  return null;
end $$;
revoke all on function private.store_report_analysis(public.reports), private.analyze_changed_report()
  from public, anon, authenticated;

create trigger reports_analyze_text after insert or update of title, description_original, category, description_language
on public.reports for each row execute function private.analyze_changed_report();

do $$
declare r public.reports;
begin
  for r in select t.* from public.reports t left join public.report_ai_analysis a on a.report_id=t.id
           where a.id is null or (a.provider is null and a.analysis_status='pending')
  loop perform private.store_report_analysis(r); end loop;
end $$;

-- Record real lifecycle transitions. These triggers deliberately omit report text,
-- proof, messages and collection codes. The existing admin-only read policy applies.
create function private.audit_recovery_transition()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  entity text := tg_argv[0];
  details jsonb := jsonb_build_object('status',new.status);
  action_name text := entity || '.created';
begin
  if tg_op='UPDATE' then
    if new.status is not distinct from old.status then return null; end if;
    action_name := entity || '.status_changed';
    details := details || jsonb_build_object('previous_status',old.status);
  end if;
  insert into public.audit_events(actor_id, action, entity_type, entity_id, metadata)
    values (auth.uid(), action_name, entity, new.id, details);
  return null;
end $$;
revoke all on function private.audit_recovery_transition() from public, anon, authenticated;

create trigger reports_audit_status after insert or update of status on public.reports
for each row execute function private.audit_recovery_transition('report');
create trigger matches_audit_status after insert or update of status on public.matches
for each row execute function private.audit_recovery_transition('match');
create trigger claims_audit_status after insert or update of status on public.claims
for each row execute function private.audit_recovery_transition('claim');
create trigger handovers_audit_status after insert or update of status on public.handovers
for each row execute function private.audit_recovery_transition('handover');

-- The recovery desk reads the saved category and retains its client-side fallback.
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
     coalesce(analysis.attributes->>'category',r.category,'') category, (coalesce(r.occurred_at,r.created_at) at time zone 'Asia/Kuala_Lumpur')::date as date,
     r.created_at created, r.updated_at updated,
     case when r.status='returned' then 'returned' when r.status='claim_pending' then 'reserved' else 'open' end status,
     (select i.storage_path from public.report_images i where i.report_id=r.id order by i.is_primary desc,i.created_at limit 1) image,
     d.verification_question question,case when r.reporter_id=u then d.private_clues end clue
   from public.reports r left join public.report_private_details d on d.report_id=r.id
   left join public.report_ai_analysis analysis on analysis.report_id=r.id
     and analysis.provider='lostlink-local' and analysis.analysis_status='completed'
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
