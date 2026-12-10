import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import vm from 'node:vm';
import { transformSync } from '@babel/core';
import ts from 'typescript';
import * as mock from '../src/lib/mock.ts';
import { translationsFor } from '../src/i18n/index.ts';

const require = createRequire(import.meta.url);
const file = new URL('../src/components/feed-screen.tsx', import.meta.url);
const source = readFileSync(file, 'utf8');

function compile() {
  const events = [];
  const code = transformSync(source, {
    filename: file.pathname, configFile: false, babelrc: false,
    parserOpts: { plugins: ['typescript', 'jsx'] },
    plugins: [[require.resolve('babel-plugin-react-compiler'), { target: '19', panicThreshold: 'none', logger: { logEvent: (_, event) => events.push(event) } }]],
  }).code;
  return { code, events };
}

// Any import we do not care about: callable, indexable, iterable as empty, prints as ''. Stable like real hook results: the same path gives the same object.
const stub = () => {
  const children = new Map(), child = key => children.get(key) ?? children.set(key, stub()).get(key);
  return new Proxy(function () {}, {
    get: (_, key) => key === Symbol.iterator ? [][Symbol.iterator].bind([]) : key === Symbol.toPrimitive ? () => '' : key === 'then' ? undefined : child(key),
    apply: () => child('()'),
    construct: () => child('new'),
  });
};
const partial = known => { const rest = stub(); return new Proxy(known, { get: (target, key) => key in target ? target[key] : rest[key] }); };

// Pure '@/lib/*' helpers run for real where node can load them; screens, hooks and native modules stay stubs.
async function realLibs(js) {
  const libs = {};
  for (const [, name] of js.matchAll(/require\("(@\/(?:lib|i18n)[^"]*)"\)/g)) {
    try { libs[name] = await import(new URL(`../src/${name.slice(2)}${name.endsWith('i18n') ? '/index' : ''}.ts`, import.meta.url)); } catch {}
  }
  return libs;
}

async function feedScreen(code) {
  const js = ts.transpileModule(code, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  const states = [], caches = [], effects = [], refs = [];
  let refIndex = 0, stateIndex = 0, cacheIndex = 0, ranEffects = false;
  const jsx = (type, props, key) => ({ type, props, key });
  const city = { id: 1, state: 'open', name: 'Vancouver' };
  const auth = { isAuthed: true, isAuthLoading: false, me: { id: 'me' }, isAdmin: false, promptLogin() {} }, communityCity = { city, setCity() {} };
  const language = { tr: text => text, t: translationsFor('ko'), language: 'ko', locale: 'ko-KR' }, visibleIds = [[], () => {}], hidden = () => false;
  const location = partial({ capture: async () => null, record: async () => {}, enabled: false, ready: true }), params = { compose: '1' }, router = { setParams() {}, push() {} };
  const imports = {
    ...await realLibs(js),
    react: {
      useEffect(effect) { if (!ranEffects) effects.push(effect); }, useLayoutEffect() {}, memo: component => component, useMemo: fn => fn(), useCallback: fn => fn, useRef: current => { const slot = refIndex++; return refs[slot] ??= { current }; },
      useState(initial) {
        const slot = stateIndex++; if (!(slot in states)) states[slot] = typeof initial === 'function' ? initial() : initial;
        return [states[slot], next => { states[slot] = typeof next === 'function' ? next(states[slot]) : next; }];
      },
    },
    'react/compiler-runtime': { c(size) { return caches[cacheIndex++] ??= Array(size).fill(Symbol.for('react.memo_cache_sentinel')); } },
    'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'Fragment' },
    'react-native': partial({ useWindowDimensions: () => ({ fontScale: 1, width: 390, height: 844 }), Platform: { OS: 'ios', select: v => v.ios ?? v.default }, StyleSheet: { create: v => v, hairlineWidth: 1, absoluteFill: {}, absoluteFillObject: {} } }),
    '@/lib/mock': { ...mock, CITIES: [city, ...mock.CITIES] },
    '@/lib/auth': { useAuth: () => auth },
    '@/lib/community-city': { useCommunityCity: () => communityCity },
    '@/hooks/use-language': { useLanguage: () => language },
    '@/hooks/use-content-translation': { useTranslationVisibleIds: () => visibleIds },
    '@/hooks/use-content-visibility': { useContentVisibility: () => hidden },
    '@/lib/ads': { adsSupported: false, feedAdPosition: () => false },
    '@/lib/location-provider': { useCommunityLocation: () => location },
    '@/hooks/use-chat-identity': { useChatIdentity: () => null },
    'expo-router': partial({ useLocalSearchParams: () => params, useRouter: () => router }),
  };
  const exports = {}, microtasks = [];
  vm.runInNewContext(js, { exports, Symbol, console, queueMicrotask: task => microtasks.push(task), require: name => imports[name] ?? stub() });
  const render = () => { refIndex = 0; stateIndex = 0; cacheIndex = 0; return exports.default({}); };
 render();   // Run first-render effects once (the compose=1 effect opens the writer), then settle.
  ranEffects = true;
  for (const effect of effects.splice(0)) { try { effect(); } catch {} }
 for (const task of microtasks.splice(0)) task();   return render;
}

const nodes = (value, seen = new Set()) => {
  if (!value || typeof value !== 'object' || seen.has(value)) return [];
  seen.add(value);
  return [value, ...Object.values(value).flatMap(child => nodes(child, seen))];
};

test('React Compiler compiles FeedScreen (a skipped screen re-renders the whole feed on every compose keystroke)', () => {
  const { events } = compile();
  const errors = events.filter(event => event.kind === 'CompileError').map(event => `${event.detail?.reason ?? event.detail?.options?.reason} @${event.detail?.loc?.start?.line ?? event.detail?.options?.loc?.start?.line}`);
  assert.deepEqual(errors, []);
  assert.ok(events.some(event => event.kind === 'CompileSuccess' && event.fnName === 'FeedScreen'));
});

const list = tree => nodes(tree).find(node => node.props?.analyticsId === 'components_feed-screen.flatlist.1');
const input = (tree, label) => nodes(tree).find(node => node.props?.onChangeText && node.props.accessibilityLabel === label);

test('typing in the compose writer leaves the feed list element untouched, so no feed row re-renders', async () => {
  const render = await feedScreen(compile().code);
  const label = translationsFor('ko').write.bodyLabel;
  const before = render();
  assert.ok(input(before, label), 'writer body input is rendered');
  assert.ok(list(before), 'feed list is rendered');
  input(before, label).props.onChangeText('a');
  const after = render();
  assert.equal(input(after, label).props.value, 'a');
  // Same element object: React skips the FlatList and every row under it on this keystroke.
  assert.equal(list(after), list(before));
});
