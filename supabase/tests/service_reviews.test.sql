begin;
set local search_path=public,extensions;
select no_plan();
select has_table('private','service_merchants','service to business mapping exists');
select has_function('public','get_service_reviews',array['text','text','integer'],'service review reader is installed');
select has_function('public','write_service_review',array['text','text','numeric','text','text'],'service review writer is installed');

insert into auth.users(id,email,raw_app_meta_data) values
('13200000-0000-4000-8000-000000000001','svc-review-one@example.invalid','{}'),
('13200000-0000-4000-8000-000000000002','svc-review-two@example.invalid','{}'),
('13200000-0000-4000-8000-000000000004','svc-review-admin@example.invalid','{"role":"admin"}');
insert into public.profiles(id,nickname,city_id,terms_accepted_at,privacy_accepted_at,ai_safety_consent_at,consent_version) values
('13200000-0000-4000-8000-000000000001','서비스후기하나','vancouver',now(),now(),now(),'test'),
('13200000-0000-4000-8000-000000000002','서비스후기둘','vancouver',now(),now(),now(),'test'),
('13200000-0000-4000-8000-000000000004','서비스후기관리','vancouver',now(),now(),now(),'test');
insert into auth.sessions(id,user_id,aal) values('13290000-0000-4000-8000-000000000004','13200000-0000-4000-8000-000000000004','aal2');
insert into storage.objects(bucket_id,name,owner,owner_id,metadata) values
('merchant-review-receipts','13200000-0000-4000-8000-000000000001/13240000-0000-4000-8000-000000000001.webp','13200000-0000-4000-8000-000000000001','13200000-0000-4000-8000-000000000001','{"mimetype":"image/webp","size":2000}'),
('merchant-review-receipts','13200000-0000-4000-8000-000000000002/13240000-0000-4000-8000-000000000002.webp','13200000-0000-4000-8000-000000000002','13200000-0000-4000-8000-000000000002','{"mimetype":"image/webp","size":2000}');
-- A published catalog with two services; the second shares a name with a promotion source row.
delete from private.city_place_catalog_city where city_id='vancouver';
insert into private.city_place_catalog_city(city_id,has_regional,payload) values('vancouver',false,
  '{"cities":{"vancouver":{"services":[{"id":"svc:vancouver:test-salon","name":"Test Salon"},{"id":"svc:vancouver:source-shop","name":"Source Shop"}]}}}');
insert into private.merchants(name,city_id,record_kind) values('Source Shop','vancouver','source');

select ok(not has_table_privilege('authenticated','private.service_merchants','SELECT,INSERT,UPDATE,DELETE'),'mapping is private');
select ok(not has_function_privilege('anon','public.write_service_review(text,text,numeric,text,text)','EXECUTE'),'guests cannot write');

select set_config('request.jwt.claims','{"role":"anon"}',true);
set local role anon;
select is(public.get_service_reviews('vancouver','svc:vancouver:nope'),null,'unknown service answers null');
select is(public.get_service_reviews('vancouver','svc:vancouver:test-salon')->>'review_count','0','a service without reviews answers with zero');
select is(public.get_service_reviews('vancouver','svc:vancouver:test-salon')->>'can_review','false','guests cannot review');
reset role;

select set_config('request.jwt.claims','{"sub":"13200000-0000-4000-8000-000000000001","role":"authenticated"}',true);
set local role authenticated;
select is(public.get_service_reviews('vancouver','svc:vancouver:test-salon')->>'can_review','true','members can review before the business row exists');
select throws_ok($$select public.write_service_review('vancouver','svc:vancouver:test-salon',8.5,'좋았어요',null)$$,'P0001','INVALID_REVIEW_RECEIPT','a receipt is required');
select throws_ok($$select public.write_service_review('vancouver','svc:vancouver:test-salon',8.5,'좋았어요','13200000-0000-4000-8000-000000000002/13240000-0000-4000-8000-000000000002.webp')$$,'P0001',null,'another member''s receipt is refused');
select throws_ok($$select public.write_service_review('vancouver','svc:vancouver:nope',8.5,'좋았어요','13200000-0000-4000-8000-000000000001/13240000-0000-4000-8000-000000000001.webp')$$,'P0001','MERCHANT_REVIEW_UNAVAILABLE','unknown services cannot be reviewed');
select lives_ok($$select public.write_service_review('vancouver','svc:vancouver:source-shop',8.5,'좋았어요','13200000-0000-4000-8000-000000000001/13240000-0000-4000-8000-000000000001.webp')$$,'a same-name existing row does not block the service');
reset role;
select is((select m.record_kind||'/'||coalesce(m.owner_id::text,'none')||'/'||(m.name<>'Source Shop')::text from private.service_merchants sm join private.merchants m on m.id=sm.merchant_id where sm.service_id='svc:vancouver:source-shop'),
  'business/none/true','the service gets its own ownerless row instead of the same-name one');
select is((select count(*)::int from private.merchant_reviews r join private.merchants m on m.id=r.merchant_id where m.name='Source Shop'),0,'the same-name row receives no review');
set local role authenticated;
select lives_ok($$select public.write_service_review('vancouver','svc:vancouver:test-salon',8.5,'좋았어요','13200000-0000-4000-8000-000000000001/13240000-0000-4000-8000-000000000001.webp')$$,'first review creates the business');
select is(public.get_service_reviews('vancouver','svc:vancouver:test-salon')->'my_review'->>'receipt_status','pending','the review waits for receipt review');
select is(public.get_service_reviews('vancouver','svc:vancouver:test-salon')->>'review_count','0','an unverified review is not public');
reset role;
select is((select count(*)::int from private.service_merchants where service_id='svc:vancouver:test-salon'),1,'one mapping row');
select is((select record_kind||'/'||consent||'/'||coalesce(owner_id::text,'none') from private.merchants m join private.service_merchants sm on sm.merchant_id=m.id
  where sm.service_id='svc:vancouver:test-salon'),'business/pending/none','the business row has no owner and no consent');

select set_config('request.jwt.claims','{"sub":"13200000-0000-4000-8000-000000000002","role":"authenticated"}',true);
set local role authenticated;
select is(jsonb_array_length(public.get_service_reviews('vancouver','svc:vancouver:test-salon')->'reviews'),0,'others do not see the pending review');
select lives_ok($$select public.write_service_review('vancouver','svc:vancouver:test-salon',6,null,'13200000-0000-4000-8000-000000000002/13240000-0000-4000-8000-000000000002.webp')$$,'second member reuses the business');
reset role;
select is((select count(*)::int from private.merchant_reviews r join private.service_merchants sm on sm.merchant_id=r.merchant_id where sm.service_id='svc:vancouver:test-salon'),2,'both reviews share one business');

select set_config('test.salon_review',(select r.id::text from private.merchant_reviews r join private.service_merchants sm on sm.merchant_id=r.merchant_id
  where sm.service_id='svc:vancouver:test-salon' and r.author_id='13200000-0000-4000-8000-000000000001'),true);
select set_config('request.jwt.claims','{"sub":"13200000-0000-4000-8000-000000000004","role":"authenticated","aal":"aal2","session_id":"13290000-0000-4000-8000-000000000004","app_metadata":{"role":"admin"}}',true);
set local role authenticated;
select lives_ok($$select public.set_admin_merchant_review_receipt((select (r->>'id')::uuid from jsonb_array_elements(public.get_admin_merchant_receipt_reviews()->'reviews') r where (r->>'id')=current_setting('test.salon_review')),'13200000-0000-4000-8000-000000000001/13240000-0000-4000-8000-000000000001.webp',now(),true,'모의 영수증 확인')$$,'admin verifies the service receipt from the existing queue');
reset role;

select set_config('request.jwt.claims','{"sub":"13200000-0000-4000-8000-000000000002","role":"authenticated"}',true);
set local role authenticated;
select is((public.get_service_reviews('vancouver','svc:vancouver:test-salon')->>'rating_average')::numeric,8.5,'only the verified review counts');
select is(public.get_service_reviews('vancouver','svc:vancouver:test-salon')->>'review_count','1','one public review');
select lives_ok($$select public.create_report('merchant_review',(select (r->>'id')::uuid from jsonb_array_elements(public.get_service_reviews('vancouver','svc:vancouver:test-salon')->'reviews') r limit 1),'other','신고 검사')$$,'a verified service review can be reported');
select is(public.get_service_reviews('vancouver','svc:vancouver:test-salon')->>'review_count','0','a reported review is hidden from the reporter');
reset role;

-- A service that leaves the catalog stops answering, and its business cannot take new reviews.
update private.city_place_catalog_city set payload='{"cities":{"vancouver":{"services":[]}}}' where city_id='vancouver';
select set_config('request.jwt.claims','{"sub":"13200000-0000-4000-8000-000000000001","role":"authenticated"}',true);
set local role authenticated;
select is(public.get_service_reviews('vancouver','svc:vancouver:test-salon'),null,'removed service answers null');
select throws_ok($$select public.write_service_review('vancouver','svc:vancouver:test-salon',9,'다시','13200000-0000-4000-8000-000000000001/13240000-0000-4000-8000-000000000001.webp')$$,'P0001','MERCHANT_REVIEW_UNAVAILABLE','removed service cannot be reviewed');
reset role;
select * from finish();
rollback;
