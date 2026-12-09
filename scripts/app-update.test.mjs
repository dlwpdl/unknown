import { withLanguageImports } from './test-language-imports.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

import { requiresAppUpdate } from '../src/lib/app-update.ts';

test('only an older installed native build is blocked', () => {
  assert.equal(requiresAppUpdate('49', 50), true);
  assert.equal(requiresAppUpdate('50', 50), false);
  assert.equal(requiresAppUpdate('51', 50), false);
  assert.equal(requiresAppUpdate(null, 50), false);
  assert.equal(requiresAppUpdate('preview', 50), false);
  assert.equal(requiresAppUpdate('49', null), false);
});

function updateGate({ dev = false, os = 'ios', environment = 'bare', build = '61', minimum = 64, failure = false, sessionPending = false } = {}) {
  let hook = 0, dirty, tree, requests = 0, policyPending = false;
  const hooks = [], pending = [], timers = new Map(), listeners = [], publicClientOptions = [], policyReplies = [];
  const client = (waitForSession = false) => ({ from: () => { const query = { select: () => query, eq: () => query, abortSignal: () => query,
    maybeSingle: async () => { requests++; if (waitForSession && sessionPending) return new Promise(() => {}); const reply = () => ({ data: { minimum_build: minimum }, error: failure ? new Error('network') : null }); if (policyPending) return new Promise(resolve => policyReplies.push(() => resolve(reply()))); return reply(); } }; return query; } });
  const same = (a, b) => a && b && a.length === b.length && a.every((value, index) => Object.is(value, b[index]));
  const imports = {
    react: {
      useState(initial) { const index = hook++; hooks[index] ??= { value: initial }; return [hooks[index].value, value => { if (typeof value === 'function') value = value(hooks[index].value); if (!Object.is(hooks[index].value, value)) { hooks[index].value = value; dirty = true; } }]; },
      useRef(initial) { return hooks[hook++] ??= { current: initial }; },
      useCallback(callback) { return (hooks[hook++] ??= { value: callback }).value; },
      useEffect(callback, deps) { const index = hook++, old = hooks[index]; if (!same(old?.deps, deps)) { old?.cleanup?.(); hooks[index] = { deps }; pending.push(() => { hooks[index].cleanup = callback(); }); } },
    },
    'react/jsx-runtime': { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) },
    'expo-application': { nativeBuildVersion: build, nativeApplicationVersion: '1.7.0' },
    'expo-constants': { __esModule: true, default: { executionEnvironment: environment }, ExecutionEnvironment: { StoreClient: 'storeClient' } },
    'expo-splash-screen': { hideAsync: async () => {} },
    'react-native': { Platform: { OS: os }, AppState: { currentState: 'active', addEventListener: (_, callback) => { listeners.push(callback); return { remove() {} }; } }, Modal: 'Modal', View: 'View', ScrollView: 'ScrollView', Image: 'Image', StyleSheet: { create: value => value } },
    '@/constants/theme': { Spacing: { three: 12 } }, '@/hooks/use-theme': { useTheme: () => ({}) },
    '@/lib/interaction-feedback': { useInteractionFeedback: () => ({ play() {} }) },
    '@/lib/app-update': { requiresAppUpdate }, '@/lib/launch-state': { markLaunchSettled() {} }, '@/components/launch-moment': { LaunchMoment: 'LaunchMoment' }, '@/components/themed-text': { ThemedText: 'ThemedText' }, '@/components/raised-action-button': { RaisedActionButton: 'RaisedActionButton' },
    '@/lib/supabase': { supabase: client(true) },
    '@supabase/supabase-js': { createClient: (_url, _key, options) => { publicClientOptions.push(options); return client(); } },
  };
  const source = ts.transpileModule(fs.readFileSync(new URL('../src/components/app-update-gate.tsx', import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  const exports = {};
  vm.runInNewContext(source, { exports, require: withLanguageImports(name => imports[name] ?? {}), __DEV__: dev, AbortController, process: { env: { EXPO_PUBLIC_SUPABASE_URL: 'https://example.supabase.co', EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'public-key' } },
    setTimeout: (callback, delay) => { const id = Symbol(); timers.set(id, { callback, delay }); return id; }, clearTimeout: id => timers.delete(id) });
  const modal = () => tree.props.children.find(node => node?.type === 'Modal');
  const intro = () => tree.props.children.find(node => node?.type === 'LaunchMoment');
  const render = async () => {
    let count = 0;
    do {
      hook = 0; dirty = false; tree = exports.AppUpdateGate({ children: 'APP' });
      for (const callback of pending.splice(0)) callback();
      for (const [id, timer] of timers) if (timer.delay === 0) { timers.delete(id); timer.callback(); }
      await new Promise(resolve => setImmediate(resolve));
    } while (dirty && ++count < 12);
    assert.ok(count < 12);
    if (intro()?.props.ready) { intro().props.onComplete(); await render(); }
  };
  const nodes = node => !node || typeof node !== 'object' ? [] : Array.isArray(node) ? node.flatMap(nodes) : [node, ...nodes(node.props?.children)];
  return { render, modal, intro, publicClientOptions, title: () => nodes(tree).find(node => node.props?.accessibilityRole === 'header')?.props.children,
    text: () => nodes(tree).filter(node => node.type === 'ThemedText').map(node => node.props.children), action: () => nodes(tree).find(node => node.type === 'RaisedActionButton')?.props, requests: () => requests,
    holdPolicy() { policyPending = true; },
    async completePolicy(nextMinimum = minimum, failed = false) { minimum = nextMinimum; failure = failed; policyPending = false; for (const reply of policyReplies.splice(0)) reply(); await render(); },
    async foreground(nextMinimum = minimum) { minimum = nextMinimum; for (const state of ['background','active']) for (const callback of listeners) callback(state); await render(); } };
}

for (const options of [{ dev: true }, { environment: 'storeClient' }, { os: 'web' }]) test(`current development/web source can reload and resume without an obsolete native build gate: ${JSON.stringify(options)}`, async () => {
  const ui = updateGate(options); await ui.render();
  assert.equal(ui.requests(), 0); assert.equal(ui.modal().props.visible, false);
  await ui.foreground(); assert.equal(ui.requests(), 0); assert.equal(ui.modal().props.visible, false);
});
test('release binaries remain blocked at startup and when the minimum rises in the foreground', async () => {
  const old = updateGate(); await old.render(); assert.equal(old.title(), '새 버전으로 업데이트해 주세요'); assert.equal(old.requests(), 1);
  assert.equal(old.action().label, 'App Store에서 업데이트'); assert.ok(old.text().includes('지금 버전 1.7.0'));
  const current = updateGate({ build: '64' }); await current.render(); assert.equal(current.modal().props.visible, false);
  await current.foreground(65); assert.equal(current.title(), '새 버전으로 업데이트해 주세요'); assert.equal(current.requests(), 2);
});
test('a release policy network error lets people in instead of locking the app', async () => {
  const ui = updateGate({ failure: true }); await ui.render(); assert.equal(ui.modal().props.visible, false); assert.equal(ui.intro(), undefined);
});

test('the launch intro is an overlay above the app, never inside the update modal', async () => {
  const ui = updateGate({ build: '64' }); ui.holdPolicy(); await ui.render();
  assert.equal(ui.modal().props.visible, false, 'Checking must not present a Modal at launch.');
  assert.equal(ui.intro().props.ready, false, 'The intro waits on screen while the policy is pending.');
  await ui.completePolicy(); assert.equal(ui.intro(), undefined); assert.equal(ui.modal().props.visible, false);
  const old = updateGate(); old.holdPolicy(); await old.render(); await old.completePolicy();
  assert.equal(old.intro(), undefined, 'A blocked build replaces the intro with the update screen.'); assert.equal(old.modal().props.visible, true);
});

test('the public release policy does not wait on stored login-session initialization', async () => {
  const ui = updateGate({ build: '69', minimum: 69, sessionPending: true }); await ui.render();
  assert.equal(ui.modal().props.visible, false);
  assert.equal(ui.publicClientOptions.length, 1);
  const auth = ui.publicClientOptions[0].auth;
  assert.equal(auth.persistSession, false);
  assert.equal(auth.autoRefreshToken, false);
  assert.equal(auth.detectSessionInUrl, false);
  assert.equal(auth.storageKey, 'gling-release-policy');
});

test('missing or malformed public minimum-build data lets people in', async () => {
  for (const minimum of [null, -1, '69', NaN]) {
    const ui = updateGate({ minimum }); await ui.render();
    assert.equal(ui.modal().props.visible, false);
  }
});

test('a validated release keeps its screen visible while the foreground policy request is pending', async () => {
  const ui = updateGate({ build: '64' }); await ui.render();
  assert.equal(ui.modal().props.visible, false);
  ui.holdPolicy(); await ui.foreground();
  assert.equal(ui.requests(), 2, 'Resuming must still recheck the published minimum.');
  assert.equal(ui.modal().props.visible, false, 'A pending refresh must not present another full-screen modal over the current screen.');
  await ui.completePolicy(); assert.equal(ui.modal().props.visible, false);
});

test('foreground policy results still block obsolete builds, and a failed recheck keeps the current state', async () => {
  const ui = updateGate({ build: '64' }); await ui.render(); ui.holdPolicy(); await ui.foreground();
  assert.equal(ui.modal().props.visible, false);
  await ui.completePolicy(65); assert.equal(ui.modal().props.visible, true); assert.equal(ui.title(), '새 버전으로 업데이트해 주세요');
  ui.holdPolicy(); await ui.foreground(); await ui.completePolicy(65, true);
  assert.equal(ui.modal().props.visible, true, 'A network failure must not unlock a build the server already blocked.');
  const open = updateGate({ build: '64' }); await open.render(); open.holdPolicy(); await open.foreground(); await open.completePolicy(64, true);
  assert.equal(open.modal().props.visible, false);
});
