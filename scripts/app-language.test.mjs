import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';

test('app language follows device preferences and supports an independent saved override', async (context) => {
  const path = new URL('../src/i18n/language.ts', import.meta.url);
  assert.ok(existsSync(path), 'App language selection has not been implemented');
  const { resolveLanguage, parseLanguagePreference } = await import(path.href);
  await context.test('device defaults and unsupported languages', () => {
    assert.equal(resolveLanguage('system', ['ko-KR']), 'ko');
    assert.equal(resolveLanguage('system', ['en-CA']), 'en');
    assert.equal(resolveLanguage('system', ['fr-CA']), 'en');
    assert.equal(resolveLanguage('system', ['ja-JP', 'ko_KR']), 'ko');
    assert.equal(resolveLanguage('system', []), 'en');
  });
  await context.test('manual override wins and returning to system works', () => {
    assert.equal(resolveLanguage('ko', ['en-CA']), 'ko');
    assert.equal(resolveLanguage('en', ['ko-KR']), 'en');
    assert.equal(resolveLanguage('system', ['ko-KR']), 'ko');
  });
  await context.test('stored values are validated without reading any account data', () => {
    for (const value of ['system', 'ko', 'en']) assert.equal(parseLanguagePreference(value), value);
    for (const value of [null, '', 'fr', 'en-US', '{}']) assert.equal(parseLanguagePreference(value), 'system');
  });
});


test('English covers the shared dictionary and language changes preserve user text', async () => {
  const { t: ko } = await import('../src/i18n/ko.ts');
  const { en } = await import('../src/i18n/en.ts');
  function keys(value, path = '') {
    return Object.entries(value).flatMap(([key, item]) => typeof item === 'object' && item !== null
      ? keys(item, path + key + '.') : [path + key]);
  }
  assert.deepEqual(keys(en).sort(), keys(ko).sort());
  const { uiEnglish } = await import('../src/i18n/ui-en.ts');
  const placeholders = text => [...new Set([...text.matchAll(/\{\d+\}/g)].map(match => match[0]))].sort();
  for (const [original, translated] of Object.entries(uiEnglish)) {
    assert.deepEqual(placeholders(translated), placeholders(original), original);
  }
  const bridge = new URL('../src/i18n/index.ts', import.meta.url);
  assert.ok(existsSync(bridge), 'Reactive language bridge is missing');
  const { t, setActiveLanguage, tr } = await import(bridge.href);
  try {
    setActiveLanguage('en');
    assert.equal(t.tabs.chat, 'Chats');
    assert.equal(tr('설정'), 'Settings');
    assert.equal(tr('멤버 {0}명', 3), 'Members: 3');
    assert.equal(tr('{0} 프로필 사진', '원문'), '원문’s profile photo');
    assert.equal(tr('이건 회원이 작성한 글입니다'), '이건 회원이 작성한 글입니다');
    assert.equal(t.search.none('원문'), 'No results for “원문”');
    setActiveLanguage('ko');
    assert.equal(t.tabs.chat, '채팅');
    assert.equal(tr('설정'), '설정');
  } finally { setActiveLanguage('ko'); }
});


test('English counts, category names and list labels read as English (QA Q21-Q27)', async () => {
  const { translateUi, translationsFor } = await import('../src/i18n/index.ts');
  const en = (text, ...values) => translateUi('en', text, ...values);
  // Bare Korean counters sit beside a label, so English shows only the number (was 'Co-hosts 1 people', 'Meetup slots 5 results').
  for (const key of ['{0}개', '{0}명', '{0}편', '{0}회']) assert.equal(en(key, 1), '1', key);
  assert.equal(translationsFor('en').feed.members(1), '1 person');
  assert.equal(translationsFor('en').chat.searchMatches(1), '1 match');
  assert.equal(translationsFor('en').chat.searchMatches(3), '3 matches');
  assert.equal(translationsFor('ko').chat.searchMatches(3), '3개');
  assert.equal(en('{0} 글', en('맛집')), 'Restaurants');
  assert.equal(en('목록 {0}개+', 192), 'List (192+)');
  assert.equal(translateUi('ko', '목록 {0}개+', 192), '목록 192개+');
  // Business categories live on 2026-11-08 (Vancouver, Toronto, Montreal).
  for (const industry of ['교육·도서', '부동산', '뷰티·피부관리', '산후·육아', '생활용품', '식품·음료', '앱·소프트웨어', '운송·이사', '웨딩·플라워', '음식점', '의료·재활',
    '교육', '기타', '뷰티·웰니스', '식물·원예', '의류', '카페', '커피·차', '음식점 · 중식', '밴쿠버', '토론토', '몬트리올']) assert.doesNotMatch(en(industry), /[가-힣]/, industry);
});

test('dates and relative times use the selected language without altering event time zones', async () => {
  const { setActiveLanguage } = await import('../src/i18n/index.ts');
  const { relativeTime } = await import('../src/lib/feed-data.ts');
  const { chillingSchedule, recommendedAgeLabel, chillingCountdown } = await import('../src/lib/chilling.ts');
  const now = Date.parse('2026-10-15T18:30:00Z');
  try {
    setActiveLanguage('en');
    assert.equal(relativeTime(new Date(now - 5 * 60000).toISOString(), now), '5 minutes ago');
    assert.equal(relativeTime(new Date(now - 86400000).toISOString(), now), 'Yesterday');
    assert.equal(recommendedAgeLabel({ recommendedAgeMin: 20, recommendedAgeMax: 39 }), 'Recommended ages 20–39');
    assert.equal(chillingCountdown({ eventKind: 'once', startsAt: new Date(now + 60000).toISOString() }, now), 'Today');
    assert.match(chillingSchedule({ eventKind: 'once', startsAt: '2026-10-15T18:30:00Z', timezone: 'America/Vancouver' }), /11:30/);
    setActiveLanguage('ko');
    assert.equal(relativeTime(new Date(now - 5 * 60000).toISOString(), now), '5분 전');
    // Days count by calendar date: 46 hours back from the afternoon of the 15th is the 13th, so "2일 전", not "어제" (QA A-noti-03).
    const local = (day, hour, minute = 0) => new Date(2026, 10, day, hour, minute);
    assert.equal(relativeTime(local(13, 15, 17).toISOString(), local(15, 14).getTime()), '2일 전');
    assert.equal(relativeTime(local(14, 9).toISOString(), local(15, 14).getTime()), '어제');
    assert.equal(relativeTime(local(14, 20).toISOString(), local(15, 14).getTime()), '18시간 전');
  } finally { setActiveLanguage('ko'); }
});


test('native device defaults read actual iOS and Android locale fields', async () => {
  const { readFileSync } = await import('node:fs');
  const vm = await import('node:vm');
  const { default: ts } = await import('typescript');
  const source = ts.transpileModule(readFileSync(new URL('../src/hooks/use-language.tsx', import.meta.url), 'utf8') + '\nexports.deviceLanguages = deviceLanguages;', { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  const platform = { OS: 'ios' };
  let apple = ['ko-KR', 'en-CA'];
  const exports = {};
  vm.runInNewContext(source, { exports, Intl, require: (name) => name === 'react' ? { createContext: () => ({}) }
    : name === 'react-native' ? { Platform: platform, Settings: { get: key => { assert.equal(key, 'AppleLanguages'); return apple; } }, I18nManager: { getConstants: () => ({ localeIdentifier: 'en_CA' }) } } : {} });
  assert.deepEqual(Array.from(exports.deviceLanguages()), ['ko-KR', 'en-CA']);
  apple = ['en-CA'];
  assert.deepEqual(Array.from(exports.deviceLanguages()), ['en-CA']);
  platform.OS = 'android';
  assert.deepEqual(Array.from(exports.deviceLanguages()), ['en_CA']);
});

test('iOS system UI (Sign in with Apple) gets the in-app language from the next launch, without wiping a language set in iOS Settings', async () => {
  const { readFileSync } = await import('node:fs');
  const vm = await import('node:vm');
  const { default: ts } = await import('typescript');
  const source = ts.transpileModule(readFileSync(new URL('../src/hooks/use-language.tsx', import.meta.url), 'utf8') + '\nexports.matchSystemUi = matchSystemUi;', { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  const platform = { OS: 'ios' }, writes = [];
  const exports = {};
  vm.runInNewContext(source, { exports, Intl, require: (name) => name === 'react' ? { createContext: () => ({}) }
    : name === 'react-native' ? { Platform: platform, Settings: { set: value => writes.push(value) } } : {} });
  exports.matchSystemUi('en', true);
  exports.matchSystemUi('ko', false);
  exports.matchSystemUi('system', false);
  exports.matchSystemUi('system', true);
  assert.deepEqual(JSON.parse(JSON.stringify(writes)), [{ AppleLanguages: ['en'] }, { AppleLanguages: ['ko'] }, { AppleLanguages: null }]);
  platform.OS = 'android';
  exports.matchSystemUi('en', true);
  assert.equal(writes.length, 3);
});

test('render formatters accept an explicit locale while preserving stored cadence and global defaults', async () => {
  const { setActiveLanguage } = await import('../src/i18n/index.ts');
  const { relativeTime } = await import('../src/lib/feed-data.ts');
  const { chillingSchedule, recommendedAgeLabel, recommendedAgeMessage, chillingCountdown } = await import('../src/lib/chilling.ts');
  const now = Date.parse('2026-10-15T18:30:00Z');
  const age = { recommendedAgeMin: 20, recommendedAgeMax: 39 };
  try {
    setActiveLanguage('ko');
    assert.equal(relativeTime(new Date(now - 5 * 60000).toISOString(), now, 'en-CA'), '5 minutes ago');
    assert.equal(recommendedAgeLabel(age, 'en-CA'), 'Recommended ages 20–39');
    assert.match(recommendedAgeMessage(age, 25, 'en-CA'), /Self-reported age 25/);
    assert.equal(chillingCountdown({ eventKind: 'once', startsAt: new Date(now + 60000).toISOString() }, now, 'en-CA'), 'Today');
    assert.equal(chillingSchedule({ eventKind: 'group', cadence: '회원이 정한 원래 주기' }, 'en-CA'), '회원이 정한 원래 주기');
    assert.equal(relativeTime(new Date(now - 5 * 60000).toISOString(), now), '5분 전');
    setActiveLanguage('en');
    assert.equal(relativeTime(new Date(now - 5 * 60000).toISOString(), now, 'ko-KR'), '5분 전');
  } finally { setActiveLanguage('ko'); }
});

test('public SSR language seed renders immediately, then restores saved or device language without changing native defaults', async () => {
  const { readFileSync } = await import('node:fs');
  const { default: vm } = await import('node:vm');
  const { default: ts } = await import('typescript');
  const { resolveLanguage, parseLanguagePreference } = await import('../src/i18n/language.ts');
  const code = ts.transpileModule(readFileSync(new URL('../src/hooks/use-language.tsx', import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  function mount(stored, props = {}) {
    const slots = [], effects = [], writes = [];
    let index = 0;
    const hooks = {
      createContext: () => ({ Provider: 'LanguageProvider' }),
      useState(initial) { const slot = index++; if (!(slot in slots)) slots[slot] = typeof initial === 'function' ? initial() : initial; return [slots[slot], value => { slots[slot] = typeof value === 'function' ? value(slots[slot]) : value; }]; },
      useRef(initial) { const slot = index++; return slots[slot] ??= { current: initial }; },
      useCallback(fn, deps) { const slot = index++; if (!slots[slot] || deps.some((value, at) => value !== slots[slot].deps[at])) slots[slot] = { fn, deps }; return slots[slot].fn; },
      useEffect(fn, deps) { const slot = index++; if (!slots[slot] || deps.some((value, at) => value !== slots[slot][at])) { slots[slot] = deps; effects.push(fn); } },
    };
    const exports = {}, modules = {
      react: hooks, 'react/jsx-runtime': { jsx: (type, props) => ({ type, props }) },
      '@react-native-async-storage/async-storage': { __esModule: true, default: { getItem: async key => { assert.equal(key, 'gling.language'); return stored; }, setItem: async (...args) => { writes.push(args); } } },
      'react-native': { Platform: { OS: 'web' }, AppState: { addEventListener: () => ({ remove() {} }) } },
      '@/i18n': { setActiveLanguage() {}, uiEnglishPending: () => null }, '@/i18n/language': { resolveLanguage, parseLanguagePreference },
    };
    vm.runInNewContext(code, { exports, Intl, navigator: { languages: ['en-CA'] }, require: name => modules[name] ?? {} });
    return { writes, render() { index = 0; return exports.LanguagePreferenceProvider({ children: 'SSR_CONTENT', ...props }); }, async flush() { effects.splice(0).forEach(effect => effect()); await new Promise(setImmediate); } };
  }
  const native = mount(null);
  assert.equal(native.render().props.children, null, 'Unseeded existing callers retain their loading gate');
  const seeded = mount(null, { initialLanguage: 'ko' });
  let tree = seeded.render();
  assert.equal(tree.props.children, 'SSR_CONTENT', 'Public SSR and first hydration cannot be blank');
  assert.equal(tree.props.value.language, 'ko');
  await seeded.flush();tree = seeded.render();assert.equal(tree.props.value.language, 'en', 'Device language applies through the existing restore effect');
  const saved = mount('ko', { initialLanguage: 'ko' });saved.render();await saved.flush();
  assert.equal(saved.render().props.value.language, 'ko', 'Saved choice continues to outrank device language');
  assert.deepEqual(seeded.writes, []);assert.deepEqual(saved.writes, [], 'Restoring language never overwrites the saved preference');
});

test('web fetches the English UI dictionary only on demand and translates once it arrives', async () => {
  const { readFileSync } = await import('node:fs');
  const vm = await import('node:vm');
  const ts = (await import('typescript')).default;
  const source = readFileSync(new URL('../src/i18n/index.ts', import.meta.url), 'utf8');
  let loads = 0, finish;
  const exports = {}, modules = {
    './en.ts': { en: {} }, './ko.ts': { t: {}, count: () => '' },
    './ui-en-source.ts': { loadUiEnglish: () => { loads++; return new Promise(resolve => { finish = resolve; }); } },
  };
  vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText,
    { exports, Proxy, Map, Promise, Object, String, Number, process: { env: { EXPO_OS: 'web' } }, require: name => modules[name] });
  assert.equal(loads, 0, 'Korean pages never fetch the English dictionary');
  const pending = exports.uiEnglishPending();
  assert.ok(pending && exports.uiEnglishPending() === pending && loads === 1);
  assert.equal(exports.translateUi('en', '설정'), '설정');
  finish({ 설정: 'Settings' }); await pending;
  assert.equal(exports.translateUi('en', '설정'), 'Settings');
  assert.equal(exports.uiEnglishPending(), null);
});

test('동네 이름 뒤 조사는 받침에 맞춰 붙는다 (QA I-compose-06)', async () => {
  const { withRo } = await import('../src/i18n/ko.ts');
  assert.equal(withRo('예일타운'), '예일타운으로');
  assert.equal(withRo('버나비'), '버나비로');
  assert.equal(withRo('롭슨'), '롭슨으로');
  assert.equal(withRo('밴쿠버 서쪽'), '밴쿠버 서쪽으로');
  assert.equal(withRo('노스 밴쿠버'), '노스 밴쿠버로');
  assert.equal(withRo('Yaletown'), 'Yaletown(으)로');
});
