import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { loadServiceReviews, writeServiceReview } from '../src/lib/merchant-reviews.ts';

const service = { cityId: 'vancouver', serviceId: 'svc:vancouver:test-salon' };
const client = (data = null) => { const calls = []; return { calls, rpc: async (name, args) => { calls.push([name, args]); return { data, error: null }; } }; };

test('service reviews call their RPCs with the service and a required receipt', async () => {
  const read = client({ review_count: 0 });
  assert.deepEqual(await loadServiceReviews(read, service, 20), { review_count: 0 });
  assert.deepEqual(read.calls, [['get_service_reviews', { p_city_id: 'vancouver', p_service_id: service.serviceId, p_offset: 20 }]]);
  const id = '13200000-0000-4000-8000-000000000001', write = client(id);
  assert.equal(await writeServiceReview(write, service, 8.5, '  좋았어요 ', 'u/r.webp'), id);
  assert.deepEqual(write.calls[0][1], { p_city_id: 'vancouver', p_service_id: service.serviceId, p_score: 8.5, p_body: '좋았어요', p_receipt_path: 'u/r.webp' });
});

test('bad input never reaches the server', async () => {
  const c = client('x');
  await assert.rejects(writeServiceReview(c, service, 8.5, '', ''), /INVALID_REVIEW_RECEIPT/);
  await assert.rejects(writeServiceReview(c, service, 8.3, '', 'u/r.webp'), /INVALID_MERCHANT_SCORE/);
  await assert.rejects(writeServiceReview(c, { ...service, serviceId: 'svc:../x' }, 8, '', 'u/r.webp'), /INVALID_SERVICE/);
  await assert.rejects(loadServiceReviews(c, { ...service, serviceId: 'nope' }), /INVALID_SERVICE/);
  assert.equal(c.calls.length, 0);
});

test('migration keeps the mapping private and shows only verified reviews', () => {
  const sql = readFileSync(new URL('../supabase/migrations/20261209120000_service_reviews.sql', import.meta.url), 'utf8');
  assert.match(sql, /revoke all on private\.service_merchants from public,anon,authenticated,service_role;/);
  assert.match(sql, /grant execute on function public\.write_service_review\(text,text,numeric,text,text\) to authenticated;/);
  const read = sql.slice(sql.indexOf('create function public.get_service_reviews'), sql.indexOf('create function public.write_service_review'));
  assert.match(read, /r\.status='published' and r\.receipt_status='verified'/);
  assert.match(read, /not private\.is_blocked_between\(uid,r\.author_id\)/);
  assert.doesNotMatch(read, /'receipt_path',r\./);
  const write = sql.slice(sql.indexOf('create function public.write_service_review'));
  assert.match(write, /if next_path is null then raise exception 'INVALID_REVIEW_RECEIPT'/);
  assert.match(write, /enforce_rate_limit\('merchant_review_new',20,interval '1 day'\)/);
  assert.doesNotMatch(write, /lower\(name\)=lower\(shop_name\)/, 'never reuses a same-name business');
  assert.ok(write.indexOf('enforce_rate_limit') < write.indexOf('insert into private.merchants'), 'rate limit runs before a business row is made');
  assert.match(sql, /SERVICE_REVIEW_REPORT_ANCHOR_CHANGED/);
});
