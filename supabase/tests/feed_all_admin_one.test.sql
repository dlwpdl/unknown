begin;
select no_plan();

-- 01 is an admin, 02 the official editor, 03 a member. 03 posts nothing special: members must stay untouched.
insert into auth.users(id,email,raw_app_meta_data,raw_user_meta_data,email_confirmed_at) values
 ('c6060000-0000-4000-8000-000000000001','one-admin@test.gling.invalid','{"role":"admin"}','{"nickname":"한개 어드민"}',now()),
 ('c6060000-0000-4000-8000-000000000002','one-editor@official.gling.invalid','{}','{"nickname":"한개 에디터"}',now()),
 ('c6060000-0000-4000-8000-000000000003','one-member@test.gling.invalid','{}','{"nickname":"한개 이웃"}',now());
insert into public.profiles(id,nickname,city_id) select id,raw_user_meta_data->>'nickname','vancouver' from auth.users where id::text like 'c6060000-%'
on conflict(id) do update set nickname=excluded.nickname,city_id=excluded.city_id;

insert into public.posts(id,author_id,city_id,tag_id,title,body,status,created_at) values
 ('c6062000-0000-4000-8000-000000000001','c6060000-0000-4000-8000-000000000001','vancouver',1,'한개점검 어드민 글','본문','published',now()-interval '3 hours'),
 ('c6062000-0000-4000-8000-000000000002','c6060000-0000-4000-8000-000000000001','vancouver',4,'한개점검 어드민 다른 주제','본문','published',now()-interval '2 hours'),
 ('c6062000-0000-4000-8000-000000000003','c6060000-0000-4000-8000-000000000002','vancouver',1,'한개점검 에디터 정보글','본문','published',now()-interval '1 hour'),
 ('c6062000-0000-4000-8000-000000000004','c6060000-0000-4000-8000-000000000003','vancouver',1,'한개점검 이웃 글','본문','published',now()-interval '4 hours');
-- Newer than anything else in the database, so 03 is the newest admin post whatever the local data holds.
update public.posts set sort_at=now()+(right(id::text,1)::integer||' hours')::interval where id::text like 'c6062000-%';

create function pg_temp.shown(p_tag smallint, p_query text, p_popular boolean) returns text language sql as $$
  select coalesce(string_agg(right(id::text,2), ',' order by id), '') from (
    select id from public.get_public_feed_page_v2('vancouver',p_tag,p_query,null,null,50) where not p_popular
    union all select id from public.get_public_popular_feed_page('vancouver',p_tag,null,null,null,null,50) where p_popular
  ) feed where id::text like 'c6062000-%'
$$;

select is(pg_temp.shown(null,null,false),'03,04','전체 (latest) keeps members and only the newest admin post');
select is(pg_temp.shown(null,null,true),'03,04','전체 (popular) keeps members and only the newest admin post');
select is(pg_temp.shown(1::smallint,null,false),'01,03,04','a topic (latest) still lists every admin post in it');
select is(pg_temp.shown(4::smallint,null,true),'02','a topic (popular) still lists every admin post in it');
select is(pg_temp.shown(null,'한개점검',false),'01,02,03,04','search in 전체 still finds every admin post');

-- Once the editor post is gone the next newest admin post takes its place in 전체.
update public.posts set status='removed' where id='c6062000-0000-4000-8000-000000000003';
select is(pg_temp.shown(null,null,false),'02,04','the next newest admin post fills the one 전체 spot');

-- An old admin post bumped to the top must not take the spot: popular only ranks the last 7 days, so it would empty 전체 there.
insert into public.posts(id,author_id,city_id,tag_id,title,body,status,created_at) values
 ('c6062000-0000-4000-8000-000000000005','c6060000-0000-4000-8000-000000000001','vancouver',1,'한개점검 끌어올린 옛 글','본문','published',now()-interval '10 days');
update public.posts set sort_at=now()+interval '9 hours' where id='c6062000-0000-4000-8000-000000000005';
select is(pg_temp.shown(null,null,false),'02,04','a bumped old admin post does not take the 전체 spot (latest)');
select is(pg_temp.shown(null,null,true),'02,04','popular 전체 still shows the newest admin post');

-- The owner's TripleUp intro stays in 전체 next to the one admin post and never takes that spot (owner 2026-12-06 "트리플업은예외").
insert into public.posts(id,author_id,city_id,tag_id,title,body,status,created_at) values
 ('c6062000-0000-4000-8000-000000000006','c6060000-0000-4000-8000-000000000001','vancouver',1,'트리플업앤코 · 한개점검 소개','본문','published',now()-interval '30 minutes');
update public.posts set sort_at=now()+interval '10 hours' where id='c6062000-0000-4000-8000-000000000006';
select is(pg_temp.shown(null,null,false),'02,04,06','the TripleUp intro shows in 전체 next to the one admin post (latest)');
select is(pg_temp.shown(null,null,true),'02,04,06','the TripleUp intro shows in 전체 next to the one admin post (popular)');

select ok(not has_function_privilege('anon','private.feed_admin_pick(text)','execute'),'clients cannot call the pick directly');
select ok(not has_function_privilege('anon','private.feed_admin_kept()','execute'),'clients cannot call the kept list directly');

select * from finish();
rollback;
