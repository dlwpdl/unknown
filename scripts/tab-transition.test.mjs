import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

test('tab transitions finish on interruption and respect system reduced motion and web motion', () => {
  const source = ts.transpileModule(fs.readFileSync(new URL('../src/components/tab-content.tsx', import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  for (const [os, reducedMotion, shouldAnimate] of [['ios', false, true], ['android', false, true], ['ios', true, false], ['web', false, false]]) {
    const exports = {}, values = [], calls = [], timers = [], moving = [], refs = [];
    let focus, shown = 'this-tab';
    // Blurring while the tab bar still shows this tab means a screen was pushed over it; another key means another tab.
    const leaveForTab = () => { shown = 'other-tab'; }, cameBack = () => { shown = 'this-tab'; };
    vm.runInNewContext(source, { exports, setTimeout: fn => timers.push(fn), clearTimeout: id => { timers[id - 1] = null; }, require(name) {
      if (name === 'react/jsx-runtime') return { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) };
      if (name === 'react') return { useCallback: fn => fn, useRef: current => { refs.push({ current }); return refs.at(-1); }, useState: initial => [typeof initial === 'function' ? initial() : initial, next => moving.push(next)] };
      if (name === 'expo-router') return { useFocusEffect: fn => { focus = fn; }, useNavigation: () => ({ getState: () => ({ index: 0, routes: [{ key: shown }] }) }) };
      if (name === '@/components/tab-bar-fade') return { TabBarFade: 'TabBarFade' };
      if (name === '@/hooks/use-theme') return { useTheme: () => ({ background: '#fff' }) };
      if (name === 'react-native-safe-area-context') return { useSafeAreaInsets: () => ({ bottom: 34 }) };
      if (name === '@/constants/theme') return { TabBarHeight: 49 };
      if (name === 'react-native-reanimated') return { useReducedMotion: () => reducedMotion };
      if (name === 'react-native') return {
        Platform: { OS: os }, View: 'View', Easing: { out: value => value, quad: 'quad' },
        Animated: { View: 'View', Value: class {
          setValue(value) { values.push(value); }
          interpolate(value) { return value; }
        }, timing(value, config) {
          assert.equal(config.toValue, 1);
          assert.equal(config.useNativeDriver, true);
          assert.ok(config.duration <= 250);
          return { start() { calls.push('start'); }, stop() { calls.push('stop'); } };
        } },
      };
      throw new Error(`Unexpected import: ${name}`);
    } });
    const resting = exports.TabContent({ children: 'content' }).props.style.flat().filter(Boolean);
    assert.ok(resting.every(part => !('opacity' in part) && !('transform' in part)), 'at rest the screen carries no fade style a remount could repaint');
    const blur = focus();
    if (shouldAnimate) {
      assert.deepEqual(values, [0]);
      leaveForTab(); blur(); cameBack();
      assert.deepEqual(calls, ['start', 'stop']);
      assert.equal(values.at(-1), 1, 'a fast switch must not leave the screen dimmed or shifted');
      const again = focus(); leaveForTab(); again(); cameBack();
      assert.equal(values.at(-1), 1);
      const unfocus = focus();
      timers.at(-1)();
      assert.equal(values.at(-1), 1, 'a dropped native fade still lands at full opacity (owner 5182a202 white veil)');
      assert.equal(moving.at(-1), false, 'the fade style is dropped once it lands, so closing a sheet cannot repaint 35% (owner white map after closing a request)');
      leaveForTab(); unfocus(); cameBack();
      // Back from a post or place pushed over the tab: the screen is shown as it was left, without replaying the fade.
      const pushedOver = focus(), before = calls.length;
      assert.equal(calls.at(-1), 'start');
      pushedOver();
      const back = focus();
      assert.equal(calls.length, before + 1, 'returning with the back button does not fade again');
      leaveForTab(); back(); cameBack(); focus();
      assert.equal(calls.at(-1), 'start', 'arriving from another tab fades in');
    } else {
      blur();
      assert.deepEqual(calls, []);
      assert.deepEqual(values, []);
      assert.deepEqual(timers, []);
      assert.deepEqual(moving, []);
    }
  }
});
