import assert from 'node:assert/strict';
import test from 'node:test';
import { signupPermissionRows } from '../src/lib/signup-permissions.ts';

const fresh = { pushConfigured: true, pushGranted: false, pushUndetermined: true, native: true, locationGranted: false, locationCanAskAgain: true };

test('a fresh device sees both rows', () => {
  assert.deepEqual(signupPermissionRows(fresh), { push: true, location: true });
});

test('push row only when tapping Continue can still turn push on', () => {
  assert.equal(signupPermissionRows({ ...fresh, pushConfigured: false }).push, false, 'push not configured');
  assert.equal(signupPermissionRows({ ...fresh, pushUndetermined: false }).push, false, 'already denied: no OS dialog');
  assert.equal(signupPermissionRows({ ...fresh, pushUndetermined: false, pushGranted: true }).push, true, 'granted: Continue saves the server setting');
});

test('location row only when the OS dialog will really appear', () => {
  assert.equal(signupPermissionRows({ ...fresh, native: false }).location, false, 'web');
  assert.equal(signupPermissionRows({ ...fresh, locationGranted: true }).location, false, 'already granted');
  assert.equal(signupPermissionRows({ ...fresh, locationCanAskAgain: false }).location, false, 'denied for good');
});
