-- LostLink AI - initial Supabase setup script
-- Intended for a NEW Supabase project. Review before running.
-- Run the complete script in Supabase Dashboard -> SQL Editor.
-- Private schema is intentionally not exposed through the Supabase Data API.

begin;

-- -----------------------------------------------------------------------------
-- 1. Private helper schema
-- -----------------------------------------------------------------------------

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to anon, authenticated, service_role;
grant usage on schema public to anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 2. Core tables
-- -----------------------------------------------------------------------------

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text,
  avatar_url text,
  preferred_language text not null default 'en'
    check (preferred_language in ('ms-MY', 'en', 'zh-Hans')),
  role text not null default 'user'
    check (role in ('user', 'admin')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.communities (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 2 and 160),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  type text not null check (type in (
    'university', 'shopping_mall', 'airport', 'office',
    'public_transport', 'event', 'other'
  )),
  city text,
  country text not null default 'Malaysia',
  is_verified boolean not null default false,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.community_members (
  id uuid primary key default gen_random_uuid(),
  community_id uuid not null references public.communities (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  member_role text not null default 'member'
    check (member_role in ('member', 'moderator', 'manager')),
  status text not null default 'pending'
    check (status in ('pending', 'active', 'suspended', 'rejected')),
  joined_at timestamptz not null default now(),
  unique (community_id, user_id)
);

create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references auth.users (id) on delete cascade,
  report_type text not null check (report_type in ('lost', 'found')),
  title text not null check (length(btrim(title)) between 2 and 120),
  description_original text not null check (length(btrim(description_original)) between 3 and 3000),
  description_language text not null default 'en'
    check (description_language in ('ms-MY', 'en', 'zh-Hans', 'other')),
  normalized_description text,
  category text,
  brand text,
  primary_colour text,
  attributes jsonb not null default '{}'::jsonb
    check (jsonb_typeof(attributes) = 'object'),
  location_name text,
  city text,
  country text not null default 'Malaysia',
  approximate_lat numeric(9, 6),
  approximate_lng numeric(9, 6),
  occurred_at timestamptz,
  visibility_scope text not null default 'public'
    check (visibility_scope in ('public', 'community')),
  community_id uuid references public.communities (id) on delete set null,
  status text not null default 'open'
    check (status in ('open', 'matched', 'claim_pending', 'returned', 'closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint reports_community_scope_requires_community
    check (visibility_scope <> 'community' or community_id is not null),
  constraint reports_coordinates_are_paired
    check ((approximate_lat is null) = (approximate_lng is null)),
  constraint reports_latitude_range
    check (approximate_lat is null or approximate_lat between -90 and 90),
  constraint reports_longitude_range
    check (approximate_lng is null or approximate_lng between -180 and 180)
);

create table if not exists public.report_images (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.reports (id) on delete cascade,
  uploaded_by uuid not null references auth.users (id) on delete cascade,
  storage_path text not null unique check (storage_path !~ '^/'),
  mime_type text not null check (mime_type in ('image/jpeg', 'image/png', 'image/webp')),
  is_primary boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.report_private_details (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null unique references public.reports (id) on delete cascade,
  private_clues text,
  verification_question text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint report_private_details_need_a_clue
    check (
      nullif(btrim(coalesce(private_clues, '')), '') is not null
      or nullif(btrim(coalesce(verification_question, '')), '') is not null
    )
);

create table if not exists public.report_ai_analysis (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null unique references public.reports (id) on delete cascade,
  provider text,
  model text,
  detected_language text,
  normalized_description text,
  attributes jsonb not null default '{}'::jsonb
    check (jsonb_typeof(attributes) = 'object'),
  confidence numeric(4, 3)
    check (confidence is null or confidence between 0 and 1),
  analysis_status text not null default 'pending'
    check (analysis_status in ('pending', 'completed', 'failed')),
  analyzed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.matches (
  id uuid primary key default gen_random_uuid(),
  lost_report_id uuid not null references public.reports (id) on delete cascade,
  found_report_id uuid not null references public.reports (id) on delete cascade,
  match_score integer not null check (match_score between 0 and 100),
  score_breakdown jsonb not null default '{}'::jsonb
    check (jsonb_typeof(score_breakdown) = 'object'),
  match_reasons jsonb not null default '[]'::jsonb
    check (jsonb_typeof(match_reasons) = 'array'),
  status text not null default 'suggested'
    check (status in ('suggested', 'dismissed', 'claim_pending', 'recovered')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint matches_distinct_reports check (lost_report_id <> found_report_id),
  unique (lost_report_id, found_report_id)
);

create table if not exists public.claims (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches (id) on delete cascade,
  claimant_id uuid not null references auth.users (id) on delete cascade,
  proof_text text not null check (length(btrim(proof_text)) >= 5),
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected', 'cancelled')),
  reviewed_by uuid references auth.users (id) on delete set null,
  reviewer_notes text,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (match_id, claimant_id)
);

create table if not exists public.handovers (
  id uuid primary key default gen_random_uuid(),
  claim_id uuid not null unique references public.claims (id) on delete cascade,
  code_hash text not null unique,
  expires_at timestamptz not null default (now() + interval '24 hours'),
  owner_confirmed_at timestamptz,
  finder_confirmed_at timestamptz,
  completed_at timestamptz,
  status text not null default 'pending'
    check (status in ('pending', 'confirmed', 'completed', 'expired', 'cancelled')),
  created_at timestamptz not null default now()
);

create table if not exists public.audit_events (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references auth.users (id) on delete set null,
  action text not null,
  entity_type text not null check (entity_type in (
    'profile', 'community', 'report', 'match', 'claim', 'handover'
  )),
  entity_id uuid,
  metadata jsonb not null default '{}'::jsonb
    check (jsonb_typeof(metadata) = 'object'),
  created_at timestamptz not null default now()
);

-- -----------------------------------------------------------------------------
-- 3. Indexes
-- -----------------------------------------------------------------------------

create index if not exists idx_community_members_user_status
  on public.community_members (user_id, status);
create index if not exists idx_community_members_community_status
  on public.community_members (community_id, status);
create index if not exists idx_reports_reporter_created
  on public.reports (reporter_id, created_at desc);
create index if not exists idx_reports_type_status_created
  on public.reports (report_type, status, created_at desc);
create index if not exists idx_reports_visibility_community_status
  on public.reports (visibility_scope, community_id, status);
create index if not exists idx_reports_city
  on public.reports (city);
create index if not exists idx_report_images_report
  on public.report_images (report_id);
create unique index if not exists idx_report_images_one_primary
  on public.report_images (report_id)
  where is_primary = true;
create index if not exists idx_report_ai_analysis_report
  on public.report_ai_analysis (report_id);
create index if not exists idx_matches_lost_status
  on public.matches (lost_report_id, status);
create index if not exists idx_matches_found_status
  on public.matches (found_report_id, status);
create index if not exists idx_claims_claimant_status
  on public.claims (claimant_id, status);
create index if not exists idx_handovers_status_expires
  on public.handovers (status, expires_at);
create index if not exists idx_audit_events_entity_created
  on public.audit_events (entity_type, entity_id, created_at desc);

-- -----------------------------------------------------------------------------
-- 4. Private helper functions
--    SECURITY DEFINER functions are kept outside the exposed public schema.
-- -----------------------------------------------------------------------------

create or replace function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = (select auth.uid())
      and p.role = 'admin'
  );
$$;

create or replace function private.is_active_member(p_community_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_community_id is not null and exists (
    select 1
    from public.community_members cm
    where cm.community_id = p_community_id
      and cm.user_id = (select auth.uid())
      and cm.status = 'active'
  );
$$;

create or replace function private.is_report_owner(p_report_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.reports r
    where r.id = p_report_id
      and r.reporter_id = (select auth.uid())
  );
$$;

create or replace function private.can_view_report(p_report_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.reports r
    where r.id = p_report_id
      and (
        r.reporter_id = (select auth.uid())
        or (r.visibility_scope = 'public' and r.status <> 'closed')
        or (
          r.visibility_scope = 'community'
          and private.is_active_member(r.community_id)
        )
        or private.is_admin()
      )
  );
$$;

create or replace function private.can_view_match(p_match_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.matches m
    join public.reports lr on lr.id = m.lost_report_id
    join public.reports fr on fr.id = m.found_report_id
    where m.id = p_match_id
      and (
        lr.reporter_id = (select auth.uid())
        or fr.reporter_id = (select auth.uid())
        or private.is_admin()
      )
  );
$$;

create or replace function private.can_view_claim(p_claim_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.claims c
    join public.matches m on m.id = c.match_id
    join public.reports fr on fr.id = m.found_report_id
    where c.id = p_claim_id
      and (
        c.claimant_id = (select auth.uid())
        or fr.reporter_id = (select auth.uid())
        or private.is_admin()
      )
  );
$$;

create or replace function private.can_review_claim(p_claim_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.claims c
    join public.matches m on m.id = c.match_id
    join public.reports fr on fr.id = m.found_report_id
    where c.id = p_claim_id
      and (
        fr.reporter_id = (select auth.uid())
        or private.is_admin()
      )
  );
$$;

create or replace function private.can_view_handover(p_claim_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.claims c
    join public.matches m on m.id = c.match_id
    join public.reports fr on fr.id = m.found_report_id
    where c.id = p_claim_id
      and (
        c.claimant_id = (select auth.uid())
        or fr.reporter_id = (select auth.uid())
        or private.is_admin()
      )
  );
$$;

create or replace function private.validate_match_pair()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  lost_report public.reports%rowtype;
  found_report public.reports%rowtype;
begin
  select * into lost_report
  from public.reports
  where id = new.lost_report_id;

  select * into found_report
  from public.reports
  where id = new.found_report_id;

  if lost_report.id is null or found_report.id is null then
    raise exception 'Both reports must exist before creating a match.'
      using errcode = '23503';
  end if;

  if lost_report.report_type <> 'lost' or found_report.report_type <> 'found' then
    raise exception 'A match must connect one lost report to one found report.'
      using errcode = '23514';
  end if;

  if lost_report.visibility_scope <> found_report.visibility_scope then
    raise exception 'Public and private community reports cannot be matched together.'
      using errcode = '23514';
  end if;

  if lost_report.visibility_scope = 'community'
     and lost_report.community_id is distinct from found_report.community_id then
    raise exception 'Private community reports can only match within the same community.'
      using errcode = '23514';
  end if;

  if lost_report.status in ('returned', 'closed')
     or found_report.status in ('returned', 'closed') then
    raise exception 'Returned or closed reports cannot receive new matches.'
      using errcode = '23514';
  end if;

  return new;
end;
$$;

create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  requested_language text;
begin
  requested_language := new.raw_user_meta_data ->> 'preferred_language';

  if requested_language is null or requested_language not in ('ms-MY', 'en', 'zh-Hans') then
    requested_language := 'en';
  end if;

  insert into public.profiles (id, full_name, preferred_language, role)
  values (
    new.id,
    coalesce(
      nullif(new.raw_user_meta_data ->> 'full_name', ''),
      nullif(new.raw_user_meta_data ->> 'name', '')
    ),
    requested_language,
    'user'
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

revoke all on function private.is_admin() from public;
revoke all on function private.is_active_member(uuid) from public;
revoke all on function private.is_report_owner(uuid) from public;
revoke all on function private.can_view_report(uuid) from public;
revoke all on function private.can_view_match(uuid) from public;
revoke all on function private.can_view_claim(uuid) from public;
revoke all on function private.can_review_claim(uuid) from public;
revoke all on function private.can_view_handover(uuid) from public;
revoke all on function private.set_updated_at() from public;
revoke all on function private.validate_match_pair() from public;
revoke all on function private.handle_new_user() from public;

revoke all on function private.is_admin() from anon;
revoke all on function private.is_active_member(uuid) from anon;
revoke all on function private.is_report_owner(uuid) from anon;
revoke all on function private.can_view_match(uuid) from anon;
revoke all on function private.can_view_claim(uuid) from anon;
revoke all on function private.can_review_claim(uuid) from anon;
revoke all on function private.can_view_handover(uuid) from anon;

 grant execute on function private.is_admin() to authenticated;
grant execute on function private.is_active_member(uuid) to authenticated;
grant execute on function private.is_report_owner(uuid) to authenticated;
grant execute on function private.can_view_report(uuid) to anon, authenticated;
grant execute on function private.can_view_match(uuid) to authenticated;
grant execute on function private.can_view_claim(uuid) to authenticated;
grant execute on function private.can_review_claim(uuid) to authenticated;
grant execute on function private.can_view_handover(uuid) to authenticated;
grant execute on function private.set_updated_at() to authenticated, service_role;
grant execute on function private.validate_match_pair() to service_role;

-- -----------------------------------------------------------------------------
-- 5. Automatic profile creation and updated_at triggers
-- -----------------------------------------------------------------------------

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute function private.handle_new_user();

drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at
before update on public.profiles
for each row execute function private.set_updated_at();

drop trigger if exists communities_set_updated_at on public.communities;
create trigger communities_set_updated_at
before update on public.communities
for each row execute function private.set_updated_at();

drop trigger if exists reports_set_updated_at on public.reports;
create trigger reports_set_updated_at
before update on public.reports
for each row execute function private.set_updated_at();

drop trigger if exists report_private_details_set_updated_at on public.report_private_details;
create trigger report_private_details_set_updated_at
before update on public.report_private_details
for each row execute function private.set_updated_at();

drop trigger if exists report_ai_analysis_set_updated_at on public.report_ai_analysis;
create trigger report_ai_analysis_set_updated_at
before update on public.report_ai_analysis
for each row execute function private.set_updated_at();

drop trigger if exists matches_set_updated_at on public.matches;
create trigger matches_set_updated_at
before update on public.matches
for each row execute function private.set_updated_at();

drop trigger if exists matches_validate_pair on public.matches;
create trigger matches_validate_pair
before insert or update of lost_report_id, found_report_id on public.matches
for each row execute function private.validate_match_pair();

-- -----------------------------------------------------------------------------
-- 6. Enable Row Level Security
-- -----------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.communities enable row level security;
alter table public.community_members enable row level security;
alter table public.reports enable row level security;
alter table public.report_images enable row level security;
alter table public.report_private_details enable row level security;
alter table public.report_ai_analysis enable row level security;
alter table public.matches enable row level security;
alter table public.claims enable row level security;
alter table public.handovers enable row level security;
alter table public.audit_events enable row level security;

-- -----------------------------------------------------------------------------
-- 7. Table grants
--    Start from no client access, then grant only the operations used by the app.
-- -----------------------------------------------------------------------------

revoke all privileges on table public.profiles from anon, authenticated;
revoke all privileges on table public.communities from anon, authenticated;
revoke all privileges on table public.community_members from anon, authenticated;
revoke all privileges on table public.reports from anon, authenticated;
revoke all privileges on table public.report_images from anon, authenticated;
revoke all privileges on table public.report_private_details from anon, authenticated;
revoke all privileges on table public.report_ai_analysis from anon, authenticated;
revoke all privileges on table public.matches from anon, authenticated;
revoke all privileges on table public.claims from anon, authenticated;
revoke all privileges on table public.handovers from anon, authenticated;
revoke all privileges on table public.audit_events from anon, authenticated;

-- Profiles: users can read their own profile and edit only non-privileged fields.
grant select on table public.profiles to authenticated;
grant update (full_name, avatar_url, preferred_language)
  on table public.profiles to authenticated;

-- Communities: public directory; only admins can create or manage entries through RLS.
grant select (id, name, slug, type, city, country, is_verified, created_at, updated_at)
  on table public.communities to anon, authenticated;
grant insert, update, delete on table public.communities to authenticated;

-- Membership: users may request membership; admins approve or manage membership.
grant select, delete on table public.community_members to authenticated;
grant insert (community_id, user_id) on table public.community_members to authenticated;
grant update (member_role, status) on table public.community_members to authenticated;

-- Reports: public reports can be browsed without login; reporting requires authentication.
grant select (
  id, report_type, title, description_original, description_language,
  normalized_description, category, brand, primary_colour, attributes,
  location_name, city, country, occurred_at, visibility_scope, community_id,
  status, created_at, updated_at
) on table public.reports to anon;
grant select (
  id, reporter_id, report_type, title, description_original, description_language,
  normalized_description, category, brand, primary_colour, attributes,
  location_name, city, country, occurred_at, visibility_scope, community_id,
  status, created_at, updated_at
) on table public.reports to authenticated;
grant insert (
  reporter_id, report_type, title, description_original, description_language,
  category, brand, primary_colour, attributes, location_name, city, country,
  approximate_lat, approximate_lng, occurred_at, visibility_scope, community_id
) on table public.reports to authenticated;
grant update (
  title, description_original, description_language,
  category, brand, primary_colour, attributes, location_name, city, country,
  approximate_lat, approximate_lng, occurred_at, visibility_scope, community_id
) on table public.reports to authenticated;

-- Images: metadata follows the visibility of its parent report.
grant select (id, report_id, storage_path, mime_type, is_primary, created_at)
  on table public.report_images to anon, authenticated;
grant insert (report_id, uploaded_by, storage_path, mime_type, is_primary)
  on table public.report_images to authenticated;
grant delete on table public.report_images to authenticated;

-- Private clues are accessible only to the report owner and admins.
grant select, delete on table public.report_private_details to authenticated;
grant insert (report_id, private_clues, verification_question)
  on table public.report_private_details to authenticated;
grant update (private_clues, verification_question)
  on table public.report_private_details to authenticated;

-- AI analysis is readable wherever the parent report is readable; writes are server-side.
grant select on table public.report_ai_analysis to anon, authenticated;

-- Match records are visible only to the two report owners and admins.
grant select on table public.matches to authenticated;

-- Claimants submit claims; finders/admins review limited claim fields.
grant select on table public.claims to authenticated;
grant insert (match_id, claimant_id, proof_text)
  on table public.claims to authenticated;
grant update (status, reviewed_by, reviewer_notes, reviewed_at)
  on table public.claims to authenticated;

-- Handover code hashes are never exposed to clients. Read status through a safe view.
grant select (
  id, claim_id, expires_at, owner_confirmed_at, finder_confirmed_at,
  completed_at, status, created_at
) on table public.handovers to authenticated;

-- Audit events are read-only to admins; Edge Functions write using server credentials.
grant select on table public.audit_events to authenticated;

-- Server-side Edge Functions use the service_role key. Never put it in the browser.
grant all privileges on all tables in schema public to service_role;

-- -----------------------------------------------------------------------------
-- 8. Row Level Security policies
-- -----------------------------------------------------------------------------

-- PROFILES
 drop policy if exists profiles_select_self_or_admin on public.profiles;
create policy profiles_select_self_or_admin
on public.profiles for select to authenticated
using (id = (select auth.uid()) or (select private.is_admin()));

drop policy if exists profiles_update_self on public.profiles;
create policy profiles_update_self
on public.profiles for update to authenticated
using (id = (select auth.uid()))
with check (id = (select auth.uid()));

-- COMMUNITIES
 drop policy if exists communities_public_read on public.communities;
create policy communities_public_read
on public.communities for select to anon, authenticated
using (true);

drop policy if exists communities_admin_insert on public.communities;
create policy communities_admin_insert
on public.communities for insert to authenticated
with check ((select private.is_admin()));

drop policy if exists communities_admin_update on public.communities;
create policy communities_admin_update
on public.communities for update to authenticated
using ((select private.is_admin()))
with check ((select private.is_admin()));

drop policy if exists communities_admin_delete on public.communities;
create policy communities_admin_delete
on public.communities for delete to authenticated
using ((select private.is_admin()));

-- COMMUNITY MEMBERS
 drop policy if exists community_members_read_self_or_admin on public.community_members;
create policy community_members_read_self_or_admin
on public.community_members for select to authenticated
using (user_id = (select auth.uid()) or (select private.is_admin()));

drop policy if exists community_members_request_join on public.community_members;
create policy community_members_request_join
on public.community_members for insert to authenticated
with check (
  user_id = (select auth.uid())
  and member_role = 'member'
  and status = 'pending'
);

drop policy if exists community_members_admin_update on public.community_members;
create policy community_members_admin_update
on public.community_members for update to authenticated
using ((select private.is_admin()))
with check ((select private.is_admin()));

drop policy if exists community_members_leave_or_admin_delete on public.community_members;
create policy community_members_leave_or_admin_delete
on public.community_members for delete to authenticated
using (user_id = (select auth.uid()) or (select private.is_admin()));

-- REPORTS
 drop policy if exists reports_read_if_visible on public.reports;
create policy reports_read_if_visible
on public.reports for select to anon, authenticated
using ((select private.can_view_report(id)));

drop policy if exists reports_insert_own on public.reports;
create policy reports_insert_own
on public.reports for insert to authenticated
with check (
  reporter_id = (select auth.uid())
  and status = 'open'
  and (
    visibility_scope = 'public'
    or (
      visibility_scope = 'community'
      and community_id is not null
      and (select private.is_active_member(community_id))
    )
  )
);

drop policy if exists reports_update_own on public.reports;
create policy reports_update_own
on public.reports for update to authenticated
using (
  reporter_id = (select auth.uid())
  and status in ('open', 'matched', 'claim_pending')
)
with check (
  reporter_id = (select auth.uid())
  and status in ('open', 'matched', 'claim_pending')
  and (
    visibility_scope = 'public'
    or (
      visibility_scope = 'community'
      and community_id is not null
      and (select private.is_active_member(community_id))
    )
  )
);

-- REPORT IMAGES
 drop policy if exists report_images_read_if_report_visible on public.report_images;
create policy report_images_read_if_report_visible
on public.report_images for select to anon, authenticated
using ((select private.can_view_report(report_id)));

drop policy if exists report_images_insert_for_own_report on public.report_images;
create policy report_images_insert_for_own_report
on public.report_images for insert to authenticated
with check (
  uploaded_by = (select auth.uid())
  and (select private.is_report_owner(report_id))
);

drop policy if exists report_images_delete_own on public.report_images;
create policy report_images_delete_own
on public.report_images for delete to authenticated
using (
  (select private.is_report_owner(report_id))
  or (select private.is_admin())
);

-- PRIVATE DETAILS
 drop policy if exists report_private_details_read_owner_admin on public.report_private_details;
create policy report_private_details_read_owner_admin
on public.report_private_details for select to authenticated
using (
  (select private.is_report_owner(report_id))
  or (select private.is_admin())
);

drop policy if exists report_private_details_insert_owner_admin on public.report_private_details;
create policy report_private_details_insert_owner_admin
on public.report_private_details for insert to authenticated
with check (
  (select private.is_report_owner(report_id))
  or (select private.is_admin())
);

drop policy if exists report_private_details_update_owner_admin on public.report_private_details;
create policy report_private_details_update_owner_admin
on public.report_private_details for update to authenticated
using (
  (select private.is_report_owner(report_id))
  or (select private.is_admin())
)
with check (
  (select private.is_report_owner(report_id))
  or (select private.is_admin())
);

drop policy if exists report_private_details_delete_owner_admin on public.report_private_details;
create policy report_private_details_delete_owner_admin
on public.report_private_details for delete to authenticated
using (
  (select private.is_report_owner(report_id))
  or (select private.is_admin())
);

-- AI ANALYSIS
 drop policy if exists report_ai_analysis_read_if_report_visible on public.report_ai_analysis;
create policy report_ai_analysis_read_if_report_visible
on public.report_ai_analysis for select to anon, authenticated
using ((select private.can_view_report(report_id)));

-- MATCHES
 drop policy if exists matches_read_participants_admin on public.matches;
create policy matches_read_participants_admin
on public.matches for select to authenticated
using ((select private.can_view_match(id)));

-- CLAIMS
 drop policy if exists claims_read_participants_admin on public.claims;
create policy claims_read_participants_admin
on public.claims for select to authenticated
using ((select private.can_view_claim(id)));

drop policy if exists claims_insert_by_lost_report_owner on public.claims;
create policy claims_insert_by_lost_report_owner
on public.claims for insert to authenticated
with check (
  claimant_id = (select auth.uid())
  and status = 'pending'
  and exists (
    select 1
    from public.matches m
    join public.reports lr on lr.id = m.lost_report_id
    join public.reports fr on fr.id = m.found_report_id
    where m.id = claims.match_id
      and m.status = 'suggested'
      and lr.reporter_id = (select auth.uid())
      and fr.reporter_id <> (select auth.uid())
  )
);

drop policy if exists claims_review_by_finder_or_admin on public.claims;
create policy claims_review_by_finder_or_admin
on public.claims for update to authenticated
using (
  (select private.can_review_claim(id))
  and status = 'pending'
)
with check (
  (select private.can_review_claim(id))
  and reviewed_by = (select auth.uid())
  and status in ('approved', 'rejected')
);

-- HANDOVERS: read-only status access for the claimant, finder and admins.
 drop policy if exists handovers_read_participants_admin on public.handovers;
create policy handovers_read_participants_admin
on public.handovers for select to authenticated
using ((select private.can_view_handover(claim_id)));

-- AUDIT EVENTS
 drop policy if exists audit_events_read_admin on public.audit_events;
create policy audit_events_read_admin
on public.audit_events for select to authenticated
using ((select private.is_admin()));

-- -----------------------------------------------------------------------------
-- 9. Safe handover status view (does not expose code_hash)
-- -----------------------------------------------------------------------------

create or replace view public.handover_status
with (security_invoker = true)
as
select
  id,
  claim_id,
  expires_at,
  owner_confirmed_at,
  finder_confirmed_at,
  completed_at,
  status,
  created_at
from public.handovers;

grant select on public.handover_status to authenticated;

-- -----------------------------------------------------------------------------
-- 10. Private report image bucket and object policies
--     Expected object path: <auth-user-uuid>/<report-uuid>/<random-file-name>
-- -----------------------------------------------------------------------------

insert into storage.buckets (
  id, name, public, file_size_limit, allowed_mime_types
)
values (
  'report-images',
  'report-images',
  false,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set
  name = excluded.name,
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists report_images_storage_read_if_report_visible on storage.objects;
create policy report_images_storage_read_if_report_visible
on storage.objects for select to anon, authenticated
using (
  bucket_id = 'report-images'
  and exists (
    select 1
    from public.reports r
    where r.id::text = (storage.foldername(name))[2]
      and (select private.can_view_report(r.id))
  )
);

drop policy if exists report_images_storage_insert_own_report on storage.objects;
create policy report_images_storage_insert_own_report
on storage.objects for insert to authenticated
with check (
  bucket_id = 'report-images'
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and exists (
    select 1
    from public.reports r
    where r.id::text = (storage.foldername(name))[2]
      and r.reporter_id = (select auth.uid())
  )
);

drop policy if exists report_images_storage_update_own_report on storage.objects;
create policy report_images_storage_update_own_report
on storage.objects for update to authenticated
using (
  bucket_id = 'report-images'
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and exists (
    select 1
    from public.reports r
    where r.id::text = (storage.foldername(name))[2]
      and r.reporter_id = (select auth.uid())
  )
)
with check (
  bucket_id = 'report-images'
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and exists (
    select 1
    from public.reports r
    where r.id::text = (storage.foldername(name))[2]
      and r.reporter_id = (select auth.uid())
  )
);

drop policy if exists report_images_storage_delete_own_report on storage.objects;
create policy report_images_storage_delete_own_report
on storage.objects for delete to authenticated
using (
  bucket_id = 'report-images'
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and exists (
    select 1
    from public.reports r
    where r.id::text = (storage.foldername(name))[2]
      and r.reporter_id = (select auth.uid())
  )
);

commit;

-- -----------------------------------------------------------------------------
-- POST-SETUP NOTES
-- -----------------------------------------------------------------------------
-- 1. Create your first user through Supabase Auth.
-- 2. Promote your own account to admin from SQL Editor, replacing the UUID:
--    update public.profiles set role = 'admin' where id = 'YOUR_AUTH_USER_UUID';
-- 3. Create communities through the admin interface or SQL Editor.
-- 4. Community users must request membership; an admin activates the membership.
-- 5. Store AI provider keys in Supabase Edge Function secrets, never in Vite env vars.
-- 6. Edge Functions should use the service_role key only server-side and must
--    independently validate the caller, report visibility and claim permissions.
-- 7. Ensure 'public' is enabled in Project Settings -> API -> Exposed schemas.
--    New tables are not automatically exposed by default on current Supabase projects.
--    Do not add the private schema to the Supabase Data API exposed schemas.
-- 8. Edge Function matching scope: public reports match public reports globally;
--    community reports match only reports in the same community. Do not leak a
--    private community report into a public match result.
-- 9. Upload report images using this path format:
--    <user-id>/<report-id>/<random-file-name>.
-- 10. Do not use the service_role key in the browser or commit it to GitHub.
