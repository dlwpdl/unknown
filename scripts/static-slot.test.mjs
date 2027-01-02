import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { adoptStatic } from '../src/components/public-web/static-slot.ts';
import { MOVE_TO_PUBLIC_SITE } from '../src/lib/public-seo.ts';

test('build-time copy moves into its slot once', () => {
  const copy = { parentNode: null };
  const slot = { children: [], appendChild(node) { node.parentNode = slot; slot.children.push(node); } };
  globalThis.document = { getElementById: id => id === 'gling-static-hub' ? copy : null };
  const ref = adoptStatic('gling-static-hub');
  ref(null); ref(slot); ref(slot);
  assert.deepEqual(slot.children, [copy]);
});

const go = (href, userAgent = 'Mozilla/5.0 (iPhone)') => {
  const url = new URL(href); let moved = null;
  vm.runInNewContext(MOVE_TO_PUBLIC_SITE, { navigator: { userAgent }, location: { hostname: url.hostname, pathname: url.pathname, search: url.search, hash: url.hash, replace: to => { moved = to; } } });
  return moved;
};
test('the first domain moves every page to the same address on gling.ca', () => {
  const old = 'https://gling.ej-entertainment.com';
  for (const path of ['/', '/vancouver', '/post?id=1&shared=1', '/?utm_source=naver', '/partner#token', '/auth/callback?code=x', '/merchant/']) assert.equal(go(old + path), `https://gling.ca${path}`);
  assert.equal(go('https://gling.ca/vancouver'), null, 'gling.ca is served from the same files and must not loop');
  assert.equal(go('http://localhost:8081/'), null);
});
test('on Android, pages the app cannot show stay in the browser', () => {
  const old = 'https://gling.ej-entertainment.com', android = 'Mozilla/5.0 (Linux; Android 15)';
  for (const path of ['/apply?event=x', '/partner#t', '/merchant/', '/merchant', '/terms.html', '/privacy']) assert.equal(go(old + path, android), null);
  for (const path of ['/', '/toronto', '/applying']) assert.equal(go(old + path, android), `https://gling.ca${path}`);
});
test('both page shells run the move first', () => {
  for (const file of ['web', 'merchant-web']) assert.match(readFileSync(new URL(`../src/${file}/+html.tsx`, import.meta.url), 'utf8'), /<meta charSet="utf-8" \/>\s*<script dangerouslySetInnerHTML=\{\{ __html: MOVE_TO_PUBLIC_SITE \}\}/);
});
