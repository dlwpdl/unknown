import { withLanguageImports } from './test-language-imports.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import { t } from '../src/i18n/ko.ts';
import * as personalInfo from '../src/lib/personal-info.ts';

const nodes = tree => !tree || typeof tree !== 'object' ? [] : [tree, ...Object.values(tree).flatMap(v => Array.isArray(v) ? v.flatMap(nodes) : nodes(v))];
function onboarding(existingProfile = null, appleSignIn = false) {
  const state = [], refs = [], calls = [], opened = [], completed = [], prompts = [];
  let cursor = 0, refCursor = 0, fail = false;
  const exports = {};
  const source = ts.transpileModule(fs.readFileSync(new URL('../src/components/profile-onboarding.tsx', import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  vm.runInNewContext(source, { exports, process: { env: {} }, setTimeout: fn => fn(), require: withLanguageImports((name) => {
    if (name === '@/lib/push-prompt') return { requestPushPrompt: reason => { prompts.push(reason); } };
    if (name === '@/lib/behavior-analytics') return { behavior() {}, flushBehavior: async () => {} };
    if (name === 'react') return {
      useEffect() {}, useRef(initial) { return refs[refCursor++] ??= { current: initial }; },
      useState(initial) { const i = cursor++; if (!(i in state)) state[i] = initial;
        return [state[i], value => { state[i] = typeof value === 'function' ? value(state[i]) : value; }]; },
    };
    if (name === 'react/jsx-runtime') return { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) };
    if (name === 'react-native-reanimated' || name === '@/hooks/use-reduced-motion') return { useReducedMotion: () => false };
    if ((name === 'react-native' || name === '@/components/analytics-controls')) return { Platform: { OS: 'web' }, StyleSheet: { create: x => x }, ...Object.fromEntries(['View','Pressable','TextInput','Modal','ScrollView'].map(x => [x,x])) };
    if (name === 'expo-linking') return { openURL: async url => { opened.push(url); } };
    if (name === '@/hooks/use-theme') return { useTheme: () => ({}) };
    if (name === '@/components/clay') return { useClay: () => false, useClayBox: () => false, ClayIcon: () => null, ClayPillFill: () => null, ClayBoxFill: () => null, ClayCoinFill: () => null, ClayControlFill: () => null, ClayPhoto: () => null };
if (name === '@/lib/interaction-feedback') return { useInteractionFeedback: () => ({ play() {} }) };
    if (name === '@/constants/theme') return { Spacing: {} };
    if (name === '@/i18n/ko') return { t };
    if (name === '@/lib/nickname') return { generateNickname: () => '새회원' };
    if (name === '@/lib/mock') return { CITIES: [] };
    if (name === '@/lib/personal-info') return personalInfo;
    if (name === '@/components/signup-source-question') return { SignupSourceQuestion: 'SignupSourceQuestion' };
    if (name === '@/components/signup-permissions') return { SignupPermissions: 'SignupPermissions' };
    if (name === '@/components/personal-info-fields') return { PersonalInfoFields: 'PersonalInfoFields' };
    if (name === '@/lib/supabase') return { supabase: { rpc: async (...args) => { calls.push(args); return { error: fail ? new Error('offline') : null }; } } };
    return {};
  }) });
  const render = () => { cursor = refCursor = 0; return exports.ProfileOnboarding({ visible: true, userId: 'member', socialPhoto: null, existingProfile, appleSignIn, onComplete: x => completed.push(x) }); };
  const boxes = () => nodes(render()).filter(n => n.props?.accessibilityRole === 'checkbox');
  const save = async () => { nodes(render()).find(n => n.props?.accessibilityState?.busy !== undefined).props.onPress(); for (let i = 0; i < 10; i++) await Promise.resolve(); };
  const question = () => nodes(render()).find(n => n.type === 'SignupSourceQuestion');
  const permissions = () => nodes(render()).find(n => n.type === 'SignupPermissions');
  const finishWelcome = () => { permissions()?.props.onDone(); question()?.props.onDone(); nodes(render()).find(n => n.props?.onContinue)?.props.onContinue(); };
  return { render, boxes, save, question, permissions, finishWelcome, prompts, calls, opened, completed, setFail: value => { fail = value; } };
}

test('signup requires each mandatory agreement; select all is optional and reversible', async () => {
  const ui = onboarding();
  assert.equal(ui.boxes().length, 5);
  assert.ok(ui.boxes().every(n => n.props.accessibilityState.checked === false));
  await ui.save(); assert.equal(ui.calls.length, 0);
  ui.boxes()[0].props.onPress();
  assert.ok(ui.boxes().every(n => n.props.accessibilityState.checked === true));
  ui.boxes()[4].props.onPress();
  assert.equal(ui.boxes()[0].props.accessibilityState.checked, 'mixed');
  for (let i = 1; i <= 3; i++) {
    ui.boxes()[i].props.onPress(); await ui.save(); assert.equal(ui.calls.length, 0);
    ui.boxes()[i].props.onPress();
  }
  ui.boxes()[0].props.onPress(); ui.boxes()[0].props.onPress();
  assert.ok(ui.boxes().every(n => n.props.accessibilityState.checked === false));
  for (let i = 1; i <= 3; i++) ui.boxes()[i].props.onPress();
  await ui.save();
  assert.equal(ui.calls[0][0], 'create_profile_with_personal_info');
  assert.equal(ui.calls[0][1].p_personal_info_version, null);
  assert.equal(ui.completed.length, 0, 'signup waits for welcome acknowledgement');
  assert.deepEqual(ui.prompts, [], 'no push sheet before the welcome screen is done');
  ui.finishWelcome();
  assert.equal(ui.completed.length, 1, 'required only can finish signup');
  assert.deepEqual(ui.prompts, [], 'the permissions step asks instead of a late push sheet');
});

test('details never check consent, optional information needs its own consent, failed persistence cannot finish', async () => {
  const ui = onboarding();
  for (const link of nodes(ui.render()).filter(n => n.props?.accessibilityRole === 'link')) link.props.onPress();
  assert.deepEqual(ui.opened, ['https://gling.ej-entertainment.com/terms?lang=ko', 'https://gling.ej-entertainment.com/privacy?lang=ko']);
  for (const detail of nodes(ui.render()).filter(n => n.props?.accessibilityState?.expanded === false)) detail.props.onPress();
  assert.ok(ui.boxes().every(n => n.props.accessibilityState.checked === false));
  const fields = nodes(ui.render()).find(n => n.type === 'PersonalInfoFields');
  assert.equal(fields.props.showConsent, false, 'no duplicated optional checkbox');
  fields.props.onChange({ fullName: '테스트', dateOfBirth: '1990-01-01', accepted: false });
  for (let i = 1; i <= 3; i++) ui.boxes()[i].props.onPress();
  ui.boxes()[4].props.onPress(); ui.setFail(true);
  await ui.save(); assert.equal(ui.completed.length, 0);
  assert.deepEqual(ui.prompts, [], 'a failed save never asks for push');
  ui.setFail(false); await ui.save();
  assert.equal(ui.calls.at(-1)[1].p_personal_info_version, personalInfo.PERSONAL_INFO_VERSION);
  ui.finishWelcome();
  assert.equal(ui.completed.length, 1);
  const existing = onboarding({ nickname: '기존회원', city_id: 'vancouver', avatar_path: null, photoUri: null });
  assert.equal(existing.boxes().length, 4);
  existing.boxes()[0].props.onPress(); await existing.save();
  assert.equal(existing.calls[0][0], 'create_profile_with_consent');
  assert.deepEqual(existing.prompts, [], 'consent-only never asks for push');
});


test('declining optional consent discards even partial or invalid personal information at submission', async () => {
  for (const draft of [
    { fullName: '테스트', dateOfBirth: '1990-01-01' },
    { fullName: '테스트', dateOfBirth: '1990-0' },
    { fullName: '', dateOfBirth: '1990-01-01' },
  ]) {
    const ui = onboarding();
    ui.boxes()[0].props.onPress();
    nodes(ui.render()).find(n => n.type === 'PersonalInfoFields').props.onChange({ ...draft, accepted: true });
    ui.boxes()[4].props.onPress();
    await ui.save();
    ui.finishWelcome();
    assert.equal(ui.completed.length, 1);
    assert.equal(ui.calls[0][1].p_full_name, null);
    assert.equal(ui.calls[0][1].p_date_of_birth, null);
    assert.equal(ui.calls[0][1].p_personal_info_version, null);
  }
});

test('consented invalid birth dates still block signup', async () => {
  const ui = onboarding();
  ui.boxes()[0].props.onPress();
  nodes(ui.render()).find(n => n.type === 'PersonalInfoFields').props.onChange({ fullName: '테스트', dateOfBirth: '2025-02-29', accepted: true });
  await ui.save();
  assert.equal(ui.calls.length, 0);
  assert.equal(ui.completed.length, 0);
});

test('Sign in with Apple signup never asks for name again (App Review 4)', async () => {
  const ui = onboarding(null, true);
  assert.equal(nodes(ui.render()).find(n => n.type === 'PersonalInfoFields'), undefined);
  assert.equal(ui.boxes().length, 4, 'no optional name consent row');
  ui.boxes()[0].props.onPress();
  await ui.save();
  assert.equal(ui.calls[0][0], 'create_profile_with_personal_info');
  assert.equal(ui.calls[0][1].p_full_name, null);
});

test('new signup shows the permissions step first, then the source question, then the welcome moment', async () => {
  const ui = onboarding();
  assert.equal(ui.permissions(), undefined);
  assert.equal(ui.question(), undefined);
  ui.boxes()[0].props.onPress();
  await ui.save();
  assert.equal(ui.permissions()?.props.userId, 'member', 'permissions step comes right after the profile is saved');
  assert.equal(ui.question(), undefined, 'question waits for the permissions step');
  ui.permissions().props.onDone();
  assert.equal(ui.permissions(), undefined);
  assert.ok(ui.question(), 'question comes after the permissions step');
  assert.equal(nodes(ui.render()).find(n => n.props?.onContinue), undefined, 'welcome waits for the question');
  ui.question().props.onDone();
  assert.equal(ui.question(), undefined);
  assert.equal(ui.completed.length, 0);
  nodes(ui.render()).find(n => n.props?.onContinue).props.onContinue();
  assert.equal(ui.completed.length, 1);
});

test('consent-only and failed saves never show the question or the permissions step', async () => {
  const existing = onboarding({ nickname: '기존회원', city_id: 'vancouver', avatar_path: null, photoUri: null });
  existing.boxes()[0].props.onPress(); await existing.save();
  assert.equal(existing.question(), undefined);
  assert.equal(existing.permissions(), undefined);
  assert.equal(existing.completed.length, 1);
  const failing = onboarding();
  failing.boxes()[0].props.onPress(); failing.setFail(true); await failing.save();
  assert.equal(failing.question(), undefined);
  assert.equal(failing.permissions(), undefined);
});
