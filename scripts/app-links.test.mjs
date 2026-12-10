import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { appPathForLink } from '../src/lib/app-links.ts';
import vm from 'node:vm';
import ts from 'typescript';

const site = 'https://gling.ej-entertainment.com';
const id = 'B20B2F28-5902-461D-8FFC-FFEF3F23B2C0', lower = id.toLowerCase(), token = '0123456789abcdef0123456789abcdef';

test('public site links open the matching app screen', () => {
  for (const [link, route] of [
    [`${site}/posts/${id}`, `/post/${lower}`],
    [`${site}/posts/${id}/`, `/post/${lower}`],
    [`${site}/post?id=${id}`, `/post/${lower}`],
    [`${site}/post?id=${id}&invite=1`, `/post/${lower}?invite=1`],
    [`${site}/company?id=${id}`, `/company/${lower}`],
    [`${site}/company/${id}`, `/company/${lower}`],
    [`${site}/company`, '/businesses'],
    [`${site}/company?id=nope`, '/businesses'],
    [`${site}/meetups?city=vancouver`, '/meetups'],
    [`${site}/invite?code=abcd-efgh`, '/invite?code=ABCDEFGH'],
    [`${site}/meetup-join?postId=${id}`, `/meetup-join?postId=${lower}`],
    [`${site}/meetup-invite?token=${token}`, `/meetup-invite?token=${token}`],
    [`${site}/vancouver/places/node-4976343547`, '/places/node-4976343547?cityId=vancouver'],
    [`${site}/calgary/places/way-7/`, '/places/way-7?cityId=calgary'],
    [`${site}/checkin?s=${id}&c=${token.slice(0, 24).toUpperCase()}`, `/checkin?s=${lower}&c=${token.slice(0, 24)}`],
  ]) assert.equal(appPathForLink(link), route, link);
});

test('unknown or malformed site links land on home without throwing', () => {
  for (const link of [`${site}/`, `${site}/merchant/x`, `${site}/admin`, `${site}/terms`, `${site}/posts/not-a-uuid`, `${site}/post?id=${id}&id=${id}`,
    `${site}/invite?code=bad`, `${site}/meetup-join?postId=x`, `${site}/vancouver/places`, `${site}/vancouver/places/abc`, `${site}/vancouver/places/node-1/x`, `${site}/meetup-invite?token=${token.toUpperCase()}`, `${site}/meetup-invite?token=${token}&token=${token}`, `${site}/%E0%A4%A`,
    `${site}/checkin?s=${id}`, `${site}/checkin?s=x&c=${token.slice(0, 24)}`, `${site}/checkin?s=${id}&c=${token}`]) assert.equal(appPathForLink(link), '/', link);
});

test('scheme links, other hosts and in-app paths pass through unchanged', () => {
  for (const link of ['gling://invite?code=ABCDEFGH', 'gling://auth/callback?code=x', 'https://example.com/posts/x', 'http://gling.ej-entertainment.com/posts/x',
    '/notifications', '/post/abc', 'com.googleusercontent.apps.x:/oauth']) assert.equal(appPathForLink(link), link, link);
});

test('old compose-tab links open the writer on home now that the tab is the map', () => {
  const exports = {};
  const source = ts.transpileModule(readFileSync(new URL('../src/app/+native-intent.tsx', import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  let announced = 0;
  vm.runInNewContext(source, { exports, require: name => name === 'expo-share-intent' ? { getShareExtensionKey: () => 'glingShareKey' } : name === '@/lib/link-open' ? { announceLinkOpen: () => { announced++; } } : { appPathForLink } });
  const open = path => exports.redirectSystemPath({ path, initial: true });
  // A cold-start link has nothing open yet; a link arriving later closes open sheets first (QA Q08).
  assert.equal(exports.redirectSystemPath({ path: 'gling://post/abc', initial: false }), 'gling://post/abc');
  assert.equal(announced, 1);
  for (const link of ['gling://compose', '/compose', '/compose?x=1']) assert.equal(open(link), '/?compose=1', link);
  for (const link of ['gling://composer', '/compose-draft', `${site}/compose`, '/notifications']) assert.notEqual(open(link), '/?compose=1', link);
  // The iOS share extension's hand-off opens the import screen (owner 2026-11-04 G3).
  assert.equal(open('gling://dataUrl=glingShareKey#text'), '/profile/import');
});

test('association files claim only paths the app maps, for the release identities', () => {
  const aasa = JSON.parse(readFileSync(new URL('../public/.well-known/apple-app-site-association', import.meta.url), 'utf8'));
  const [detail] = aasa.applinks.details;
  assert.deepEqual(detail.appIDs, ['P3X3452TDZ.com.dlwpdl.gling']);
  for (const { '/': path } of detail.components) assert.ok(!/merchant|admin|business|terms|privacy/.test(path), path);
  const [link] = JSON.parse(readFileSync(new URL('../public/.well-known/assetlinks.json', import.meta.url), 'utf8'));
  assert.equal(link.target.package_name, 'com.dlwpdl.gling');
  for (const fingerprint of link.target.sha256_cert_fingerprints) assert.match(fingerprint, /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/);
  const app = JSON.parse(readFileSync(new URL('../app.json', import.meta.url), 'utf8')).expo;
  assert.deepEqual(app.ios.associatedDomains, ['applinks:gling.ej-entertainment.com', 'applinks:gling.ca']);
  const filter = app.android.intentFilters.find(item => item.autoVerify);
  assert.ok(filter.data.every(entry => entry.scheme === 'https' && ['gling.ej-entertainment.com', 'gling.ca'].includes(entry.host)));
  // Native mapping must agree with the URLs both platforms claim, on both hosts (Android pairs every host with every path).
  for (const entry of filter.data.filter(item => item.path || item.pathPrefix)) for (const host of [site, 'https://gling.ca']) {
    const sample = `${host}${entry.path ? `${entry.path}?id=${id}&code=ABCDEFGH&postId=${id}&token=${token}&s=${id}&c=${token.slice(0, 24)}` : `${entry.pathPrefix}${id}`}`;
    assert.notEqual(appPathForLink(sample), '/', sample);
  }
});
