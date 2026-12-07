-- LostLink AI production hardening applied on 7 Dec 2026.
-- This is a post-migration SQL record, not a Supabase CLI migration.
-- Apply after the baseline and live_recovery migrations on a fresh project.

begin;

-- The application uses the single authenticated lostlink_apply RPC instead.
drop function if exists public.lostlink_create_community(text,text,text,text,text,text);
drop function if exists public.lostlink_review_membership(uuid,text);

-- Membership-owner reads are already returned through the secured snapshot RPC.
drop policy if exists community_members_read_channel_owner on public.community_members;

-- Avoid retaining a redundant region index alongside the indexed report fields.
drop index if exists public.reports_region_idx;

-- Keep the self/admin membership deletion predicate initplan-friendly.
drop policy if exists community_members_leave_or_admin_delete on public.community_members;
create policy community_members_leave_or_admin_delete
on public.community_members
for delete to authenticated
using (
  (
    user_id = (select auth.uid())
    and not exists (
      select 1
      from public.communities ch
      where ch.id = community_members.community_id
        and ch.created_by = (select auth.uid())
    )
  )
  or (select private.is_admin())
);

-- Cover foreign keys reported by Supabase's performance advisor.
create index if not exists audit_events_actor_id_idx on public.audit_events(actor_id);
create index if not exists claims_reviewed_by_idx on public.claims(reviewed_by);
create index if not exists communities_created_by_idx on public.communities(created_by);
create index if not exists report_images_uploaded_by_idx on public.report_images(uploaded_by);
create index if not exists reports_community_id_idx on public.reports(community_id);

commit;

notify pgrst, 'reload schema';
