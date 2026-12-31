begin;
create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions;
select plan(7);

-- Fixtures only: their own triggers would take the lock this file checks for.
set local session_replication_role=replica;

insert into auth.users(id,email) values
  ('fa000000-0000-4000-8000-000000000001','fa-reader@example.invalid'),
  ('fa000000-0000-4000-8000-000000000002','fa-other@example.invalid');
insert into public.profiles(id,nickname,city_id,terms_accepted_at,privacy_accepted_at,ai_safety_consent_at) values
  ('fa000000-0000-4000-8000-000000000001','읽는이','vancouver',now(),now(),now()),
  ('fa000000-0000-4000-8000-000000000002','다른이','vancouver',now(),now(),now());
insert into public.posts(id,author_id,city_id,tag_id,title,body,posted_on,status) values
  ('fa200000-0000-4000-8000-000000000001','fa000000-0000-4000-8000-000000000002','vancouver',1,'보이는 글','본문',current_date,'published'),
  ('fa200000-0000-4000-8000-000000000002','fa000000-0000-4000-8000-000000000002','vancouver',1,'내려간 글','본문',current_date,'removed');
insert into public.notifications(id,user_id,kind,category,target_type,target_id,body) values
  ('fa300000-0000-4000-8000-000000000001','fa000000-0000-4000-8000-000000000001','post_like','post_likes','post','fa200000-0000-4000-8000-000000000001','보임'),
  ('fa300000-0000-4000-8000-000000000002','fa000000-0000-4000-8000-000000000001','post_like','post_likes','post','fa200000-0000-4000-8000-000000000002','숨김'),
  ('fa300000-0000-4000-8000-000000000003','fa000000-0000-4000-8000-000000000002','account_security','system','post','fa200000-0000-4000-8000-000000000001','남의 알림');
set local session_replication_role=origin;

select is((select count(*)::int from public.user_notifications),0,'no signed-in member, no rows');
select set_config('request.jwt.claims','{"sub":"fa000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
select results_eq($$select body from public.user_notifications$$,array['보임'],'a role that skips row security still gets the full check');
set local role authenticated;
select results_eq($$select body from public.user_notifications$$,array['보임'],'a member sees their own visible alert only');
select results_eq($$select body from public.notifications$$,array['보임'],'the table itself answers the same');
select lives_ok($$select public.get_identity_conversation_inbox(null)$$,'the chat list opens');
select lives_ok($$select public.get_pending_chilling_requests()$$,'the request list opens');
reset role;
select is((select count(*)::int from pg_locks where locktype='advisory' and objid=810033 and pid=pg_backend_pid()),0,'neither read holds the shared relationship lock');

select * from finish();
rollback;
