import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { reportedServices, withReceiptPrices } from '../src/lib/city-services.ts';
import { isEvidenceUrl, readServiceReceipts, serviceReceiptError } from '../src/lib/service-price-reports.ts';

const page = { item: 'Coupe femme', itemKo: '여성 컷', price: 45, type: 'fixed', unit: 'per_service', sourceUrl: 'https://x.test/prices', observedAt: '2026-11-28T00:00:00Z' };
const service = { id: 'svc:montreal:miso', name: 'Miso', subs: ['hair'], prices: [page] };
const receipt = (over = {}) => ({ id: 'r1', serviceId: service.id, sub: 'hair', item: '여성 컷', unit: 'per_service', price: 52, tax: 'included', paidOn: '2026-12-05', status: 'approved', mine: false, ...over });

test('an approved receipt replaces an older page price and keeps it as was', () => {
  const [merged] = withReceiptPrices([service], [receipt()]);
  assert.equal(merged.prices.length, 1);
  assert.deepEqual({ ...merged.prices[0] }, { item: 'Coupe femme', itemKo: '여성 컷', price: 52, type: 'fixed', unit: 'per_service', tax: 'included', source: 'receipt', sourceUrl: '', observedAt: '2026-12-05', was: { price: 45, observedAt: page.observedAt } });
});

test('pending, rejected, older-than-page and other-business receipts change nothing', () => {
  for (const r of [receipt({ status: 'pending' }), receipt({ status: 'rejected' }), receipt({ paidOn: '2026-11-01' }), receipt({ serviceId: 'svc:montreal:other' }), receipt({ sub: 'nails' })])
    assert.equal(withReceiptPrices([service], [r])[0], service);
});

test('the newest receipt wins and a new item is added for the sub', () => {
  const [merged] = withReceiptPrices([service], [receipt({ id: 'a', price: 50, paidOn: '2026-12-01' }), receipt({ id: 'b', price: 55, paidOn: '2026-12-06' }), receipt({ id: 'c', item: '남성 컷', price: 30 })]);
  assert.deepEqual(merged.prices.map(p => [p.itemKo ?? p.item, p.price, p.sub ?? null]), [['여성 컷', 55, null], ['남성 컷', 30, 'hair']]);
});

test('server rows are read forgivingly and errors map to member copy', () => {
  assert.deepEqual(readServiceReceipts([{ ...receipt(), price: '52.00' }, { id: 'bad' }, null]).map(r => r.price), [52]);
  assert.deepEqual(readServiceReceipts('nope'), []);
  assert.equal(serviceReceiptError(new Error('PHOTO_DUPLICATE')), '이미 보낸 영수증 사진이에요.');
  assert.equal(serviceReceiptError(new Error('boom')), '보내지 못했어요. 잠시 후 다시 해 주세요.');
});

test('migration keeps receipts private and review admin-only', () => {
  const sql = readFileSync(new URL('../supabase/migrations/20261208120000_service_price_reports.sql', import.meta.url), 'utf8');
  assert.match(sql, /revoke all on private\.service_price_reports from public,anon,authenticated,service_role;/);
  assert.match(sql, /values\('service-price-receipts','service-price-receipts',false,/);
  assert.match(sql, /fingerprint text not null unique/);
  assert.match(sql, /enforce_rate_limit\('service_price_report',5,interval '1 day'\)/);
  assert.match(sql, /delete_after=now\(\)\+interval '30 days'/);
  const review = sql.slice(sql.indexOf('create function public.review_admin_service_price_report'));
  assert.match(review.slice(0, 200 + review.indexOf('ADMIN_REQUIRED')), /if not private\.is_admin\(\) then raise exception 'ADMIN_REQUIRED'/);
  assert.match(sql, /grant execute on function public\.claim_service_receipt_cleanup\(integer\), public\.finish_service_receipt_cleanup\(uuid\[\]\) to service_role;/);
  // The public list never carries the sender id or the photo.
  const list = sql.slice(sql.indexOf('create function public.get_service_price_reports'), sql.indexOf('-- 운영팀'));
  assert.doesNotMatch(list, /'userId'|photo_path/);
});

const business = (over = {}) => receipt({ id: 'n1', serviceId: 'report:n1', sub: 'hair_women', item: '여성 컷', name: '한빛 헤어', place: '123 Robson St', ...over });

test('an approved new-business report becomes a compare entry without a map pin', () => {
  const [entry] = reportedServices([business()]);
  assert.deepEqual({ id: entry.id, name: entry.name, mid: entry.mid, subs: entry.subs, address: entry.address, website: entry.website, lat: entry.lat },
    { id: 'report:n1', name: '한빛 헤어', mid: 'beauty', subs: ['hair_women'], address: '123 Robson St', website: undefined, lat: undefined });
  assert.equal(entry.prices[0].price, 52);
  assert.equal(entry.prices[0].source, 'receipt');
  assert.equal(reportedServices([business({ place: 'https://hanbit.test' })])[0].website, 'https://hanbit.test');
  // Pending, a listed business's receipt and an unknown sub stay out.
  assert.deepEqual(reportedServices([business({ status: 'pending' }), receipt(), business({ sub: 'nope' })]), []);
});

test('new-business rows keep name and place, and only https links count as evidence', () => {
  assert.deepEqual(readServiceReceipts([business()]).map(r => [r.name, r.place]), [['한빛 헤어', '123 Robson St']]);
  assert.equal(isEvidenceUrl(' https://hanbit.test/prices '), true);
  for (const bad of ['http://hanbit.test', 'hanbit.test', 'https://a b', 'https://x']) assert.equal(isEvidenceUrl(bad), false, bad);
});

test('new-business migration: members only, shared daily cap, evidence required, business analytics', () => {
  const sql = readFileSync(new URL('../supabase/migrations/20261209130000_service_business_reports.sql', import.meta.url), 'utf8');
  const submit = sql.slice(sql.indexOf('create function public.submit_service_business_report'), sql.indexOf('create or replace function public.get_service_price_reports'));
  assert.match(submit, /auth\.uid\(\)/);
  assert.match(submit, /enforce_rate_limit\('service_price_report',5,interval '1 day'\)/);
  assert.match(sql, /grant execute on function public\.submit_service_business_report\([^)]*\) to authenticated;/);
  assert.doesNotMatch(sql, /submit_service_business_report\([^)]*\) to (anon|public)/);
  assert.match(sql, /service_price_reports_evidence/);
  assert.match(sql, /'business_view','business_directions','business_website','business_call'/);
  // The profile screen is a screen of its own for visits and button events, like src/lib/analytics.ts.
  assert.equal((sql.match(/''event-detail'',''service-detail''/g) ?? []).length, 2);
  assert.match(sql, /''business_view''\)\) views/);
  assert.match(sql, /raise exception/);
});
