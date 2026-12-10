begin;
select no_plan();

insert into public.cities(id,name,province,timezone,is_open) values ('reach-test','노출검사','BC','UTC',true);
insert into private.city_place_catalog_city(city_id,has_regional,payload) values ('reach-test',false,
  '{"cities":{"reach-test":{"services":[{"id":"svc:reach-test:nail-a","name":"검사 네일"},{"id":"svc:reach-test:nail-b","name":"검사 네일 2"}]}}}');
insert into auth.users(id,email,raw_app_meta_data) values
('99999999-1111-1111-1111-111111111111','reach-a@example.invalid','{}'),
('99999999-7777-7777-7777-777777777777','reach-admin@example.invalid','{"role":"admin"}');
insert into public.profiles(id,nickname,city_id,created_at) values
('99999999-1111-1111-1111-111111111111','노출검사1','reach-test',now()),
('99999999-7777-7777-7777-777777777777','노출관리','reach-test',now());

-- Guest: business actions with a session only.
select set_config('request.jwt.claims','{"role":"anon"}',true);
set local role anon;
select is(public.record_product_event('business_card','svc:reach-test:nail-a','reach-test','ios','guestsession-aaaaaaaaaaaa'),true,'guest card open is recorded');
select is(public.record_product_event('business_card','svc:reach-test:nail-a','reach-test','ios','guestsession-aaaaaaaaaaaa'),false,'same guest, card and day counts once');
select is(public.record_product_event('business_website','svc:reach-test:nail-a','reach-test','ios','guestsession-aaaaaaaaaaaa'),true,'guest website click is recorded');
select throws_ok($$select public.record_product_event('business_card','svc:reach-test:nail-a','reach-test','ios',null)$$,'P0001','AUTH_REQUIRED','guest needs a session');
select throws_ok($$select public.record_product_event('business_card','svc:reach-test:nail-a','reach-test','ios','short')$$,'P0001','AUTH_REQUIRED','guest session must look random');
select throws_ok($$select public.record_product_event('place_view','osm:node:1','reach-test','ios','guestsession-aaaaaaaaaaaa')$$,'P0001','AUTH_REQUIRED','guests record business actions only');
select throws_ok($$select public.record_product_event('business_card','svc:reach-test:missing','reach-test','ios','guestsession-aaaaaaaaaaaa')$$,'P0001','BUSINESS_NOT_FOUND','guests cannot invent businesses');
select throws_ok($$select public.record_product_event('business_card','svc:reach-test:nail-a','reach-test','ios')$$,'42501',null,'the old four-argument form stays members only');
-- A new random session per call must not reset the limit: it follows the client IP.
select set_config('request.headers','{"cf-connecting-ip":"203.0.113.9","x-forwarded-for":"198.51.100.1"}',true);
select is((select count(*)::int from (select public.record_product_event('business_view','svc:reach-test:nail-b','reach-test','ios','flood-'||lpad(g::text,20,'0')) from generate_series(1,30) g) x),30,'30 guest calls a minute from one IP pass');
select throws_ok($$select public.record_product_event('business_view','svc:reach-test:nail-b','reach-test','ios','flood-fresh-session-000000')$$,'P0001','RATE_LIMITED','a fresh session does not reset the per-IP limit');
select set_config('request.headers','{"cf-connecting-ip":"203.0.113.10","x-forwarded-for":"198.51.100.1"}',true);
select is(public.record_product_event('business_view','svc:reach-test:nail-b','reach-test','ios','other-ip-session-0000000000'),true,'another IP keeps its own limit');
reset role;
select is((select count(*)::int from private.guest_event_attempts where client ~ '^[0-9a-f]{32}$'),34,'every accepted guest call keeps only an IP hash');

-- Member: the old four-argument call still works and the new card kind is accepted.
select set_config('request.jwt.claims','{"sub":"99999999-1111-1111-1111-111111111111","role":"authenticated"}',true);
set local role authenticated;
select is(public.record_product_event('business_card','svc:reach-test:nail-a','reach-test','ios'),true,'member card open via the old signature');
select is(public.record_product_event('business_view','svc:reach-test:nail-a','reach-test','android','guestsession-ignoredforauth'),true,'member call with a session stays a member row');
reset role;
select is((select count(*)::int from private.product_events where user_id is null and target_id='svc:reach-test:nail-a'),2,'two guest rows');
select is((select count(*)::int from private.product_events where user_id is not null and session_id is null and target_id='svc:reach-test:nail-a'),2,'member rows keep no session');

-- Admin table: cards and guests per business; a tier filter leaves guests out.
insert into auth.sessions(id,user_id,aal) values ('99999999-aaaa-aaaa-aaaa-aaaaaaaaaaaa','99999999-7777-7777-7777-777777777777','aal2');
select set_config('request.jwt.claims','{"sub":"99999999-7777-7777-7777-777777777777","role":"authenticated","aal":"aal2","session_id":"99999999-aaaa-aaaa-aaaa-aaaaaaaaaaaa","app_metadata":{"role":"admin"}}',true);
set local role authenticated;
select is((select r->>'cards' from jsonb_array_elements(public.get_admin_performance(7,'reach-test','all',false,'all')->'discovery'->'rows') r where r->>'targetId'='svc:reach-test:nail-a'),'2','card opens from guest and member');
select is((select r->>'guests' from jsonb_array_elements(public.get_admin_performance(7,'reach-test','all',false,'all')->'discovery'->'rows') r where r->>'targetId'='svc:reach-test:nail-a'),'2','guest actions shown apart');
select is((select r->>'guests' from jsonb_array_elements(public.get_admin_performance(7,'reach-test','free',false,'all')->'discovery'->'rows') r where r->>'targetId'='svc:reach-test:nail-a'),'0','a tier filter leaves guests out');
reset role;

select * from finish();
rollback;
