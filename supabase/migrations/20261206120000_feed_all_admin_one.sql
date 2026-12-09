-- Owner 2026-12-06, temporary ("임시로 당분간"): the info, job and rent posts the admin collects were burying members' posts
-- in 전체. In 전체 (no topic, no search) a city now shows only its newest post from an admin account; the others stay under
-- their own topic and in search. Admin accounts = app role admin or the @official.gling.invalid editor. Meetups and every
-- other author (members, operated characters) are unchanged. To undo, redefine the two base functions without this clause.

create function private.feed_admin_authors() returns setof uuid
language sql stable security definer set search_path='' as $$
  select u.id from auth.users u
  where u.raw_app_meta_data->>'role' = 'admin' or coalesce(u.email, '') like '%@official.gling.invalid';
$$;

-- The one admin post 전체 keeps: the newest one the feeds would otherwise list (same eligibility, viewer filters aside).
create function private.feed_admin_pick(p_city_id text) returns uuid
language sql stable security definer set search_path='' as $$
  select post.id from private.business_public_posts post
  join public.profiles profile on profile.id = post.author_id and profile.account_status = 'active'
  where post.city_id = p_city_id and post.status = 'published' and post.room_preview is null
    and post.author_id in (select private.feed_admin_authors())
    and private.listing_alive(post.kind, post.status, post.listing_status, post.expires_at)
  order by post.sort_at desc, post.id desc limit 1;
$$;
revoke all on function private.feed_admin_authors(), private.feed_admin_pick(text) from public, anon, authenticated, service_role;

do $feed$
declare
  item record;
  definition text;
begin
  for item in select * from (values
    ('private.business_base_get_public_feed_page_v2(text,smallint,text,timestamptz,uuid,integer)',
     'and (p_tag_id is null or post.tag_id = p_tag_id)', 'p_tag_id is not null or q is not null'),
    ('private.business_base_get_public_popular_feed_page(text,smallint,bigint,timestamptz,uuid,timestamptz,integer)',
     '(p_tag_id is null or post.tag_id=p_tag_id)', 'p_tag_id is not null')
  ) as feed(signature, anchor, keep_all) loop
    definition := pg_get_functiondef(item.signature::regprocedure);
    if array_length(string_to_array(definition, item.anchor), 1) <> 2 then raise exception 'FEED_ADMIN_ONE_ANCHOR_CHANGED: %', item.signature; end if;
    execute replace(definition, item.anchor, item.anchor || format(
      ' and (%s or post.room_preview is not null or post.author_id not in (select private.feed_admin_authors())'
      ' or post.id = (select private.feed_admin_pick(p_city_id)))', item.keep_all));
  end loop;
end $feed$;
