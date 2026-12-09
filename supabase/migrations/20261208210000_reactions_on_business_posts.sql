-- Likes and saves on posts published under a business name failed with an RLS error:
-- the insert check read public.posts as the member, and the restrictive
-- "official post actors are private" policy hides business-authored rows from members.
-- Check the post the same way create_thread_comment does, without exposing the business actor.
create or replace function private.can_react_to_post(p_post_id uuid, p_viewer uuid)
returns boolean
language sql
stable
security definer
set search_path to ''
as $$
  select exists (
    select 1 from public.posts p join public.profiles author on author.id = p.author_id
    where p.id = p_post_id and p.status = 'published' and author.account_status = 'active'
      and (coalesce(p.room_preview->>'access', '') <> 'invite' or private.meetup_invite_allowed(p.id, p_viewer))
      and not private.is_blocked_between(p_viewer, p.author_id)
  );
$$;
revoke all on function private.can_react_to_post(uuid, uuid) from public, anon;
grant execute on function private.can_react_to_post(uuid, uuid) to authenticated;

drop policy if exists "users create own post reactions" on public.post_reactions;
create policy "users create own post reactions" on public.post_reactions for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and private.is_active_account((select auth.uid()))
    and private.can_react_to_post(post_id, (select auth.uid()))
  );
