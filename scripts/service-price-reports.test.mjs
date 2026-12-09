import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { withReceiptPrices } from '../src/lib/city-services.ts';
import { readServiceReceipts, serviceReceiptError } from '../src/lib/service-price-reports.ts';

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
