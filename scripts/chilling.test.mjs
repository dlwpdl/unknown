import assert from 'node:assert/strict';
import test from 'node:test';
import { chillingCountdown, chillingKind, chillingSchedule, chillingTimezoneLabel, configureChillingEvent, normalizeChillingEvent, shiftChillingSchedule } from '../src/lib/chilling.ts';

test('legacy rooms stay persistent; explicit one-off events have their own category', () => {
  assert.equal(chillingKind({}), 'group');
  assert.equal(chillingKind({ eventKind: 'once' }), 'once');
});

test('admission availability separates event expiry, closure and a full host-inclusive capacity', async () => {
  const { chillingAvailability } = await import('../src/lib/chilling.ts');
  const now = Date.parse('2026-10-06T12:00:00Z');
  const room = { eventKind: 'once', endsAt: '2026-10-07T12:00:00Z', memberCount: 5, capacity: 6 };
  assert.equal(chillingAvailability(room, now), 'open');
  assert.equal(chillingAvailability({ ...room, memberCount: 6 }, now), 'full');
  assert.equal(chillingAvailability({ ...room, memberCount: 6, closed: true }, now), 'closed');
  assert.equal(chillingAvailability({ ...room, endsAt: '2026-10-06T12:00:00Z', closed: true }, now), 'ended');
  assert.equal(chillingAvailability({ ...room, eventKind: 'group', endsAt: '2026-10-01T12:00:00Z' }, now), 'open');
  assert.equal(chillingAvailability({ memberCount: 1 }, now), 'open');
});

test('meetup detail bar keeps one action: host review, my request, apply, or a disabled state', async () => {
  const { meetupBarAction } = await import('../src/lib/chilling.ts');
  const bar = (state) => meetupBarAction({ own: false, participating: false, loading: false, availability: 'open', ...state });
  assert.deepEqual(bar({ own: true, availability: 'ended' }), { action: 'review', label: '신청자 검토', disabled: false, busy: false });
  assert.deepEqual(bar({ loading: true }), { action: null, label: '확인 중…', disabled: true, busy: true });
  assert.equal(bar({ participating: true, availability: 'full' }).action, 'status', 'an applicant can still open their request when full');
  assert.equal(bar({}).action, 'apply');
  for (const [availability, label] of [['full', '정원 마감'], ['closed', '모집 마감'], ['ended', '종료된 모임']]) {
    assert.deepEqual(bar({ availability }), { action: null, label, disabled: true, busy: false });
  }
});

test('countdown marks today, tomorrow and later one-off starts only', () => {
  const now = new Date('2026-09-22T09:00:00').getTime();
  assert.equal(chillingCountdown({ eventKind: 'once', startsAt: '2026-09-22T23:00:00' }, now), '오늘');
  assert.equal(chillingCountdown({ eventKind: 'once', startsAt: '2026-09-23T01:00:00' }, now), '내일');
  assert.equal(chillingCountdown({ eventKind: 'once', startsAt: '2026-09-26T01:00:00' }, now), 'D-4');
  assert.equal(chillingCountdown({ eventKind: 'once', startsAt: '2026-09-22T08:00:00' }, now), null);
  assert.equal(chillingCountdown({ eventKind: 'group', cadence: '매주 토요일' }, now), null);
  assert.equal(chillingCountdown({ eventKind: 'once' }, now), null);
});

test('one-off time is formatted in the event timezone and persistent cadence stays distinct', () => {
  assert.match(chillingSchedule({ eventKind: 'once', startsAt: '2026-09-26T17:00:00Z', timezone: 'America/Vancouver' }), /9월 26일.*10:00/);
  assert.equal(chillingSchedule({ eventKind: 'group', cadence: '매주 토요일' }), '매주 토요일');
  assert.equal(chillingSchedule({}), '일정은 모임에서 정해요');
  assert.equal(chillingSchedule({}, 'en-CA'), 'Schedule set in the group');
  assert.equal(chillingSchedule({ eventKind: 'once', startsAt: 'invalid', timezone: 'bad' }), '일정 확인 필요');
  assert.match(chillingSchedule({ eventKind: 'once', startsAt: '2026-09-26T17:00:00Z', endsAt: '2026-09-27T19:00:00Z', timezone: 'America/Vancouver' }), /9월 26일.*10:00.*9월 27일.*12:00/);
});

const once = { kind: 'once', startsAt: '2099-09-26T17:00:00Z', endsAt: '2099-09-26T19:00:00Z', timezone: 'America/Vancouver', cadence: '', capacity: 6 };
test('party, festival, and sports meetups keep their discovery category', () => {
  for (const category of ['party', 'festival', 'sports']) assert.equal(normalizeChillingEvent({ ...once, category }).category, category);
  assert.throws(() => normalizeChillingEvent({ ...once, category: 'other' }), /INVALID_EVENT_CATEGORY/);
});
test('event configuration sends only public schedule fields and does not gate free hosting', async () => {
  let sent;
  await configureChillingEvent({ rpc: async (name, args) => { sent = { name, args }; return { error: null }; } }, 'post-1', once);
  assert.deepEqual(sent, { name: 'configure_chilling_event', args: {
    p_post_id: 'post-1', p_kind: 'once', p_starts_at: '2099-09-26T17:00:00.000Z', p_ends_at: '2099-09-26T19:00:00.000Z',
    p_timezone: 'America/Vancouver', p_cadence: null, p_capacity: 6,
  } });
});

test('switching a draft to a persistent group clears its old one-off schedule', async () => {
  let sent;
  await configureChillingEvent({ rpc: async (_name, args) => { sent = args; return { error: null }; } }, 'post-2', { ...once, kind: 'group', cadence: '  매주 토요일  ' });
  assert.deepEqual(sent, { p_post_id: 'post-2', p_kind: 'group', p_starts_at: null, p_ends_at: null, p_timezone: null, p_cadence: '매주 토요일', p_capacity: 6 });
});

test('invalid schedule and capacity never reach the server; server denial is preserved', async () => {
  let calls = 0;
  const client = { rpc: async () => { calls++; return { error: new Error('NOT_OWNER') }; } };
  for (const patch of [{ endsAt: once.startsAt }, { timezone: 'not-a-timezone' }, { capacity: 1 }, { capacity: 3.5 }, { capacity: 5001 }, { kind: 'group', cadence: '  ' }]) {
    await assert.rejects(configureChillingEvent(client, 'post-1', { ...once, ...patch }));
  }
  assert.equal(calls, 0);
  await assert.rejects(configureChillingEvent(client, 'post-1', once), /NOT_OWNER/);
});

test('recommended ages validate whole inclusive bounds and never imply an admission gate', async () => {
  const { normalizeChillingEvent, recommendedAgeLabel, recommendedAgeMessage } = await import('../src/lib/chilling.ts');
  const room = { recommendedAgeMin: 20, recommendedAgeMax: 39 };
  assert.equal(recommendedAgeLabel(room), '권장 만 20~39\u2060세');
  assert.equal(recommendedAgeLabel({}), '연령대 무관');
  assert.equal(normalizeChillingEvent({ ...once, ...room }).recommendedAgeMax, 39);
  let sent;
  const client = { rpc: async (_name, args) => { sent = args; return { error: null }; } };
  await configureChillingEvent(client, 'post-1', { ...once, recommendedAgeMin: 0, recommendedAgeMax: 120 });
  assert.equal(sent.p_recommended_age_min, 0);
  assert.equal(sent.p_recommended_age_max, 120);
  await configureChillingEvent(client, 'post-1', { ...once, recommendedAgeMin: null, recommendedAgeMax: null });
  assert.equal(sent.p_recommended_age_min, null);
  assert.equal(sent.p_recommended_age_max, null);
  for (const patch of [{ recommendedAgeMin: 20 }, { recommendedAgeMin: 40, recommendedAgeMax: 39 }, { recommendedAgeMin: -1, recommendedAgeMax: 39 }, { recommendedAgeMin: 20, recommendedAgeMax: 121 }, { recommendedAgeMin: 20.5, recommendedAgeMax: 39 }]) {
    assert.throws(() => normalizeChillingEvent({ ...once, ...patch }), /INVALID_RECOMMENDED_AGE/);
  }
  assert.match(recommendedAgeMessage(room, 20), /권장 연령대에 해당/);
  assert.match(recommendedAgeMessage(room, 39), /권장 연령대에 해당/);
  assert.match(recommendedAgeMessage(room, 40), /달라도 신청/);
  assert.match(recommendedAgeMessage(room, null), /없어도 신청/);
});

test('same-day schedules show the date once and zones read as names, not IANA ids', () => {
  const room = { eventKind: 'once', startsAt: '2026-06-12T17:00:00Z', endsAt: '2026-06-12T19:00:00Z', timezone: 'America/Vancouver' };
  const ko = chillingSchedule(room, 'ko-KR');
  assert.equal((ko.match(/6월 12일/g) ?? []).length, 1, ko);
  assert.match(ko, /– (?:오후|PM) 12:00$/); // ICU 78 (this Node) abbreviates to PM; phones and older ICU say 오후.
  assert.equal((chillingSchedule({ ...room, endsAt: '2026-06-13T19:00:00Z' }, 'ko-KR').match(/6월/g) ?? []).length, 2);
  assert.doesNotMatch(chillingTimezoneLabel(room, 'ko-KR'), /America\//);
  assert.equal(chillingTimezoneLabel({ eventKind: 'once' }, 'ko-KR'), null);
});

test('zone names never call a December meetup daylight time', () => {
  for (const startsAt of ['2026-12-26T17:30:00Z', '2026-07-01T17:30:00Z']) {
    const room = { eventKind: 'once', startsAt, timezone: 'America/Vancouver' };
    assert.equal(chillingTimezoneLabel(room, 'en-CA'), 'Pacific Time');
    assert.doesNotMatch(chillingTimezoneLabel(room, 'ko-KR'), /하계|표준시/);
  }
});

test('moving a start keeps the chosen duration and leaves an unreadable schedule for validation', () => {
  const draft = { startsAt: '2099-09-26T17:00:00.000Z', endsAt: '2099-09-26T19:30:00.000Z' };
  assert.deepEqual(shiftChillingSchedule(draft, '2099-09-27T09:00:00.000Z'), { startsAt: '2099-09-27T09:00:00.000Z', endsAt: '2099-09-27T11:30:00.000Z' });
  assert.deepEqual(shiftChillingSchedule(draft, ''), { startsAt: '', endsAt: draft.endsAt });
  assert.deepEqual(shiftChillingSchedule({ ...draft, endsAt: '' }, '2099-09-27T09:00:00.000Z'), { startsAt: '2099-09-27T09:00:00.000Z', endsAt: '' });
});

test('picked weekdays read as a schedule with the next date on the meetup clock, and bad shapes fall back to the cadence text', async () => {
  const { meetupRecurrenceText, nextMeetupLabel, normalizeMeetupRecurrence } = await import('../src/lib/chilling.ts');
  const { nextWeeklyStart } = await import('../src/lib/chilling-date.ts');
  const saturday = { days: [6], time: '19:00', timezone: 'America/Toronto' };
  assert.match(meetupRecurrenceText(saturday, 'ko-KR'), /^매주 토요일 (?:오후|PM) 7:00$/); // ICU 78 (this Node) says PM; phones say 오후.
  assert.equal(meetupRecurrenceText({ ...saturday, days: [1, 3] }, 'en-CA'), 'Every Mon, Wed, 7:00 p.m.');
  // Friday 2026-11-20 20:00 Toronto (Saturday 01:00 UTC): the next start is Saturday the 21st, 19:00 Toronto.
  const friday = Date.parse('2026-11-21T01:00:00Z');
  assert.equal(new Date(nextWeeklyStart([6], '19:00', 'America/Toronto', friday)).toISOString(), '2026-11-22T00:00:00.000Z');
  assert.equal(nextMeetupLabel(saturday, 'ko-KR', friday), '다음 모임 11월 21일');
  // Today's slot already passed: a week later.
  assert.equal(new Date(nextWeeklyStart([5], '19:00', 'America/Toronto', friday)).toISOString(), '2026-11-28T00:00:00.000Z');
  assert.equal(nextWeeklyStart([], '19:00', 'America/Toronto', friday), null);
  assert.deepEqual(normalizeMeetupRecurrence({ days: [3, 1, 3], time: '07:30', timezone: 'America/Vancouver' }), { days: [1, 3], time: '07:30', timezone: 'America/Vancouver' });
  for (const bad of [null, { days: [], time: '19:00', timezone: 'America/Toronto' }, { days: [7], time: '19:00', timezone: 'America/Toronto' }, { days: [1], time: '24:00', timezone: 'America/Toronto' }, { days: [1], time: '19:00', timezone: 'Mars/Base' }]) assert.equal(normalizeMeetupRecurrence(bad), null);
  assert.match(chillingSchedule({ eventKind: 'group', cadence: '매주 토요일 오후 7:00', recurrence: saturday }, 'ko-KR'), /^매주 토요일 (?:오후|PM) 7:00 · 다음 모임 \d+월 \d+일$/);
  assert.equal(chillingSchedule({ eventKind: 'group', cadence: '첫째 주 토요일', recurrence: { days: [9] } }, 'ko-KR'), '첫째 주 토요일');
  assert.throws(() => normalizeChillingEvent({ kind: 'group', startsAt: '', endsAt: '', timezone: '', cadence: '매주', recurrence: { days: [8], time: '19:00', timezone: 'America/Toronto' }, capacity: 6 }), /INVALID_CADENCE/);
  assert.equal('recurrence' in normalizeChillingEvent({ kind: 'group', startsAt: '', endsAt: '', timezone: '', cadence: '매주', recurrence: null, capacity: 6 }), false);
});
