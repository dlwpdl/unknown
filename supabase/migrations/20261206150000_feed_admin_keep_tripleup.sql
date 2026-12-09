-- Owner 2026-12-06 "트리플업은예외": the TripleUp & Co intro (the owner's own business, posted from an admin account) stays
-- in 전체 next to the one admin post 20261206120000 keeps. Matched by title so a reposted intro stays exempt too.
-- To drop the exemption, redefine private.feed_admin_kept() to return no rows.

create function private.feed_admin_kept() returns setof uuid
language sql stable security definer set search_path='' as $$
  select post.id from public.posts post
  where post.title like '트리플업앤코%' and post.author_id in (select private.feed_admin_authors());
$$;
revoke all on function private.feed_admin_kept() from public, anon, authenticated, service_role;

-- The kept intro must not also take the one 전체 spot, or 전체 would show no collected post at all.
create or replace function private.feed_admin_pick(p_city_id text) returns uuid
language sql stable security definer set search_path='' as $$
  select post.id from private.business_public_posts post
  join public.profiles profile on profile.id = post.author_id and profile.account_status = 'active'
  where post.city_id = p_city_id and post.status = 'published' and post.room_preview is null
    and post.author_id in (select private.feed_admin_authors())
    and post.id not in (select private.feed_admin_kept())
    and private.listing_alive(post.kind, post.status, post.listing_status, post.expires_at)
  order by post.created_at desc, post.id desc limit 1;
$$;

do $feed$
declare
  signature text;
  anchor constant text := 'post.id = (select private.feed_admin_pick(p_city_id))';
  definition text;
begin
  foreach signature in array array[
    'private.business_base_get_public_feed_page_v2(text,smallint,text,timestamptz,uuid,integer)',
    'private.business_base_get_public_popular_feed_page(text,smallint,bigint,timestamptz,uuid,timestamptz,integer)'
  ] loop
    definition := pg_get_functiondef(signature::regprocedure);
    if array_length(string_to_array(definition, anchor), 1) <> 2 then raise exception 'FEED_ADMIN_KEEP_ANCHOR_CHANGED: %', signature; end if;
    execute replace(definition, anchor, anchor || ' or post.id in (select private.feed_admin_kept())');
  end loop;
end $feed$;
