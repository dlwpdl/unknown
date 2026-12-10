import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { checkMerchantWeb } from './check-merchant-web.mjs';
import { publicWebFetch } from '../src/lib/public-web.ts';

const privateRpcs = ['get_admin_performance', 'write_user_review', 'write_manner_review', 'get_manner_review_state', 'get_my_manner_feedback', 'appeal_manner_review',
  'write_meetup_review', 'get_my_meetup_review_inbox', 'get_my_meetup_review_queue', 'get_meetup_sessions', 'create_meetup_session', 'check_in_meetup',
  'confirm_meetup_attendance', 'claim_meetup_attendance', 'get_chat_suggestion_context', 'send_suggested_message',
  'get_admin_trust_content', 'review_admin_trust_target', 'get_trust_safety_content', 'get_message_safety_context',
  'get_admin_creator_directory', 'get_admin_creator_deal', 'record_admin_creator_deal', 'link_admin_creator_deal_merchant', 'get_admin_merchant_creator_deals', 'get_admin_dashboard_origin'];

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'gling-web-trust-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const publicDir = join(root, 'public'), merchantDir = join(publicDir, 'merchant');
  for (const dir of [publicDir, merchantDir]) {
    mkdirSync(join(dir, '_expo'), { recursive: true }); mkdirSync(join(dir, 'auth'));
  }
  mkdirSync(join(publicDir, 'profile'));
  const publicHtml = 'city-hero-heading <meta name="robots" content="noindex"><style>--bg:#111;--text:#fff;--accent:#9283AC;color:#746486;--bg:#F7F7FB;--accent:#6E4AA2</style>gling-3d-wordmark-dark-web.webp gling-3d-wordmark.png https://apps.apple.com/ca/app/id6809273242 <script type="application/ld+json">{}</script><script src="/_expo/entry.js"></script> 아동 안전 표준 CSAE CSAM gling@ej-entertainment.com Cybertip.ca';
  for (const page of ['index', 'meetups', 'company', 'business', 'terms', 'privacy', 'account-deletion', 'child-safety', 'post', 'chat', 'meetup-join', 'meetup-profile', 'meetup-application', 'auth/callback', 'profile/membership', 'apply', 'partner', 'report', 'get', 'checkin']) writeFileSync(join(publicDir, `${page}.html`), publicHtml);
  writeFileSync(join(publicDir, 'invite.html'), `${publicHtml}<meta property="og:title" content="invite"><meta property="og:image" content="cover">`);
  writeFileSync(join(publicDir, 'en.html'), `<html lang="en"><link rel="alternate" hreflang="ko" href="https://gling.ej-entertainment.com/"/>${publicHtml.replace('{}', '{"@type":"FAQPage"}')}`);
  writeFileSync(join(publicDir, 'robots.txt'), 'Sitemap: https://gling.ej-entertainment.com/sitemap.xml format=sitemap&city= Disallow: /merchant/ Disallow: /admin');
  for (const file of ['sitemap.xml', 'llms.txt']) writeFileSync(join(publicDir, file), 'public discovery');
  cpSync(fileURLToPath(new URL('../public/.well-known', import.meta.url)), join(publicDir, '.well-known'), { recursive: true });
  writeFileSync(join(publicDir, 'ads.txt'), 'google.com, pub-2361293253164911, DIRECT, f08c47fec0942fa0\n');
  const merchantHtml = '<meta name="robots" content="noindex,nofollow"><meta name="referrer" content="no-referrer"><script src="/merchant/_expo/entry.js"></script>';
  for (const page of ['index', 'terms', 'privacy', 'auth/callback', 'auth/kakao']) writeFileSync(join(merchantDir, `${page}.html`), merchantHtml);
  return { publicDir, merchantDir, publicBundle: join(publicDir, '_expo', 'entry.js'), merchantBundle: join(merchantDir, '_expo', 'entry.js') };
}
const checkPublic = directory => spawnSync(process.execPath, [fileURLToPath(new URL('./check-public-web.mjs', import.meta.url)), directory], { encoding: 'utf8' });

test('anonymous public transport rejects every private trust and suggestion RPC before sending', async () => {
  let calls = 0;
  const request = publicWebFetch('https://example.supabase.co', 'public-key', async () => { calls++; return new Response('{}'); });
  for (const marker of privateRpcs) await assert.rejects(request(`https://example.supabase.co/rest/v1/rpc/${marker}`, { method: 'POST', body: '{}' }), /PUBLIC_WEB_READ_ONLY/);
  assert.equal(calls, 0);
});

test('public and merchant exports preserve public review getters and merchant asset paths', t => {
  const files = fixture(t);
  const publicRpcs = 'get_manner_summary get_public_user_profile get_public_user_activity get_meetup_reviews';
  writeFileSync(files.publicBundle, publicRpcs); writeFileSync(files.merchantBundle, `${publicRpcs} get_my_merchant_access`);
  checkMerchantWeb(files.merchantDir);
  const result = checkPublic(files.publicDir); assert.equal(result.status, 0, result.stderr);
});

test('public export fails without the app link association files', t => {
  const files = fixture(t);
  writeFileSync(files.publicBundle, 'public client'); writeFileSync(files.merchantBundle, 'merchant client');
  rmSync(join(files.publicDir, '.well-known', 'assetlinks.json'));
  const result = checkPublic(files.publicDir);
  assert.notEqual(result.status, 0); assert.match(result.stderr, /assetlinks\.json/);
});

test('exports reject static HTML that lost its client hydration scripts', t => {
  const files = fixture(t);
  for (const file of [files.publicBundle, files.merchantBundle]) writeFileSync(file, 'public client');
  for (const directory of [files.publicDir, files.merchantDir]) {
    const file = join(directory, 'index.html');
    writeFileSync(file, readFileSync(file, 'utf8').replace(/<script src="[^"]+"><\/script>/, ''));
  }
  const result = checkPublic(files.publicDir);
  assert.notEqual(result.status, 0); assert.match(result.stderr, /hydration scripts are missing/);
  assert.throws(() => checkMerchantWeb(files.merchantDir), /hydration scripts are missing/);
});

for (const marker of privateRpcs) {
  test(`public and merchant exports reject private RPC ${marker}`, t => {
    const files = fixture(t);
    writeFileSync(files.publicBundle, marker); writeFileSync(files.merchantBundle, 'get_my_merchant_access');
    const result = checkPublic(files.publicDir);
    assert.notEqual(result.status, 0, `${marker} escaped public bundle verification`);
    assert.ok(result.stderr.includes(marker), result.stderr);
    writeFileSync(files.publicBundle, 'get_manner_summary'); writeFileSync(files.merchantBundle, marker);
    assert.throws(() => checkMerchantWeb(files.merchantDir), error => error.message.includes(marker), `${marker} escaped merchant bundle verification`);
    const nested = checkPublic(files.publicDir);
    assert.notEqual(nested.status, 0, `${marker} escaped nested merchant verification`);
    assert.ok(nested.stderr.includes(marker), nested.stderr);
  });
}
