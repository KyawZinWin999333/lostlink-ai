-- Run as the project owner in the SQL Editor. All fixtures exist only inside this
-- transaction. The application actions run with the authenticated client role.
begin;
create function pg_temp.qa_act(actor uuid, action jsonb) returns jsonb
language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub',actor::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',actor,'role','authenticated')::text,true);
  if auth.uid() is distinct from actor then raise exception 'Test identity not set'; end if;
  return public.lostlink_apply(jsonb_build_object('requestId',gen_random_uuid()) || action);
end $$;

do $$
<<qa>>
declare
  owner_id uuid:=gen_random_uuid(); finder_id uuid:=gen_random_uuid(); staff uuid:=gen_random_uuid();
  outsider uuid:=gen_random_uuid(); member_id uuid; point uuid:=gen_random_uuid(); channel_id uuid;
  invite text; lost_id uuid; found_id uuid; claim_id uuid; handover_id uuid; match_id uuid; handover_code text;
  request jsonb; intake jsonb; desk jsonb; method text; viewed_status text; analysis_id uuid;
begin
  insert into auth.users (id,raw_user_meta_data)
    select id, jsonb_build_object('full_name','LostLink QA') from unnest(array[owner_id,finder_id,staff,outsider]) id;
  if (select count(*) from public.profiles where id in (owner_id,finder_id,staff,outsider) and role='user') <> 4
    then raise exception 'Sign-up profile trigger failed'; end if;

  if exists(select 1 from public.report_images i left join storage.objects o
    on o.bucket_id='report-images' and o.name=i.storage_path where o.id is null)
    then raise exception 'A linked image is missing from storage'; end if;
  if not exists(select 1 from storage.buckets where id='report-images' and not public)
    then raise exception 'Missing private image bucket'; end if;

  set local role authenticated;
  channel_id:=(pg_temp.qa_act(staff,jsonb_build_object('type','createChannel','name','QA '||point,
    'description','','category','school','state','Selangor','area','Shah Alam'))->>'channel')::uuid;
  invite:=public.lostlink_snapshot()->'invites'->channel_id::text->>'token';
  foreach member_id in array array[owner_id,finder_id] loop
    perform pg_temp.qa_act(member_id,jsonb_build_object('type','join','channel',channel_id,'invite',invite));
    perform pg_temp.qa_act(staff,jsonb_build_object('type','admit','channel',channel_id,'user',member_id,'approve',true));
  end loop;
  reset role;
  if (select count(*) from public.community_members where community_id=channel_id and status='active')<>3
    then raise exception 'Channel membership failed'; end if;
  insert into private.collection_points(id,community_id,staff_id,name,address,hours,state,town)
    values(point,channel_id,staff,'Temporary QA counter','Campus','9–5','Selangor','Shah Alam');
  set local role authenticated;

  foreach method in array array['counter','meeting'] loop
    found_id:=gen_random_uuid(); lost_id:=gen_random_uuid();
    intake:=jsonb_build_object('type','report','scope',channel_id,'title','Botol hijau','description','Botol hijau saya',
      'language','ms','date',current_date,'location','Library','area','Shah Alam','state','Selangor','category','bottle');
    request:=intake || jsonb_build_object('id',found_id,'kind','found','requestId',gen_random_uuid(),
      'clue','QA hidden marking','question','Which marking?');
    if method='counter' then request:=request||jsonb_build_object('point',point); end if;
    perform pg_temp.qa_act(finder_id,request);
    perform pg_temp.qa_act(finder_id,request);
    select id into strict analysis_id from public.report_ai_analysis where report_id=found_id
      and analysis_status='completed' and detected_language='ms-MY' and attributes->'colours'='["green"]'::jsonb;
    perform pg_temp.qa_act(owner_id,intake||jsonb_build_object('id',lost_id,'kind','lost'));
    desk:=public.lostlink_snapshot();
    if not exists(select 1 from jsonb_array_elements(desk->'reports') item where item->>'id'=found_id::text
      and item->>'clue' is null and item->>'question'='Which marking?' and item->>'category'='bottle')
      then raise exception 'The owner cannot see the correct report'; end if;
    if method='meeting' then
      perform pg_temp.qa_act(finder_id,intake||jsonb_build_object('type','edit','id',found_id,'kind','found',
        'title','水瓶','description','我的蓝色水瓶','language','zh','question','Which marking?','clue','QA hidden marking',
        'expected',(select item->>'updated' from jsonb_array_elements(desk->'reports') item where item->>'id'=found_id::text)));
      if not exists(select 1 from public.report_ai_analysis a where a.id=analysis_id
        and a.detected_language='zh' and a.attributes->'colours'='["blue"]'::jsonb and a.confidence is null
        and a.normalized_description='我的蓝色水瓶') then raise exception 'Report edit left a stale analysis'; end if;
    end if;

    claim_id:=(pg_temp.qa_act(owner_id,jsonb_build_object('type','claim','lost',lost_id,'found',found_id,
      'proof','QA hidden marking','score',95,'reasons',jsonb_build_array('category'),'message','Can I collect it?'))->>'claim')::uuid;
    perform pg_temp.qa_act(finder_id,jsonb_build_object('type','message','id',claim_id,'body','Yes, please.'));
    perform pg_temp.qa_act(finder_id,jsonb_build_object('type','review','id',claim_id,'approve',true));
    if method='counter' then
      perform pg_temp.qa_act(staff,jsonb_build_object('type','receiveDropoff','found',found_id,'point',point));
    else
      perform pg_temp.qa_act(finder_id,jsonb_build_object('type','proposeMeeting','id',claim_id,'place','Library', 'when',now()+interval '1 day'));
      perform pg_temp.qa_act(owner_id,jsonb_build_object('type','acceptMeeting','id',claim_id,
        'proposal',(select m->>'proposal' from jsonb_array_elements(public.lostlink_snapshot()->'meetings') m where m->>'claim'=claim_id::text)));
    end if;
    handover_code:=pg_temp.qa_act(owner_id,jsonb_build_object('type','issue','id',claim_id))->>'code';
    perform pg_temp.qa_act(case when method='counter' then staff else finder_id end,
      jsonb_build_object('type','redeem','id',claim_id,'code',handover_code));
    perform pg_temp.qa_act(owner_id,jsonb_build_object('type','confirm','id',claim_id));

    select h.id,h.status into strict handover_id,viewed_status from public.handover_status h where h.claim_id=qa.claim_id;
    if viewed_status<>'completed' then raise exception 'Participant handover view is stale'; end if;
    if (select count(*) from public.reports where id in (found_id,lost_id) and status='returned')<>2
      then raise exception 'Reports did not reach returned'; end if;
    select m.id into strict match_id from public.matches m where m.lost_report_id=lost_id and m.found_report_id=found_id and m.status='recovered';
    if exists(select 1 from public.audit_events a where a.entity_id=claim_id)
      then raise exception 'Participant could read the admin event history'; end if;
    perform set_config('request.jwt.claim.sub',outsider::text,true);
    perform set_config('request.jwt.claims',jsonb_build_object('sub',outsider,'role','authenticated')::text,true);
    if exists(select 1 from public.report_ai_analysis where report_id=found_id)
      or exists(select 1 from public.handover_status where id=handover_id)
      then raise exception 'Private recovery visible to a nonmember'; end if;

    reset role;
    if (select count(*) from private.claim_messages m where m.claim_id=qa.claim_id)<>2
      then raise exception 'Missing conversation'; end if;
    if (select count(*) from public.audit_events where entity_id=found_id and action='report.created' and actor_id=finder_id)<>1
      then raise exception 'Report creation or retry was incorrectly audited'; end if;
    if not exists(select 1 from public.audit_events where entity_id=handover_id and actor_id=owner_id and metadata->>'status'='completed')
      or not exists(select 1 from public.audit_events where entity_id=match_id and metadata->>'status'='recovered')
      or not exists(select 1 from public.audit_events where entity_id=claim_id and metadata->>'status'='approved')
      then raise exception 'Missing recovery audit events'; end if;
    if method='counter' and not exists(select 1 from private.collection_custody where collection_custody.found_id=qa.found_id
      and received_by=staff and released_by=staff) then raise exception 'Counter custody failed'; end if;
    set local role authenticated;
  end loop;
  reset role;
end $$;
select 'Passed both collection routes, report analysis, audit records and participant visibility' as table_check;
rollback;
