-- Follow-up to 20261206120000: pick the admin post 전체 keeps by when it was written, not by sort_at. An older admin
-- post that was bumped became the pick, and because popular only ranks posts written in the last 7 days, popular 전체
-- then showed no admin post at all (Toronto's popular 전체 went empty).

create or replace function private.feed_admin_pick(p_city_id text) returns uuid
language sql stable security definer set search_path='' as $$
  select post.id from private.business_public_posts post
  join public.profiles profile on profile.id = post.author_id and profile.account_status = 'active'
  where post.city_id = p_city_id and post.status = 'published' and post.room_preview is null
    and post.author_id in (select private.feed_admin_authors())
    and private.listing_alive(post.kind, post.status, post.listing_status, post.expires_at)
  order by post.created_at desc, post.id desc limit 1;
$$;
