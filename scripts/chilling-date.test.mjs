import test from 'node:test';
import assert from 'node:assert/strict';
import { localDateInput, parseLocalDateInput, mergePickerDate } from '../src/lib/chilling-date.ts';
test('local date entry round trips without manual UTC offsets and rejects impossible dates', () => {
  const date = new Date(2027, 0, 12, 17, 30);
  assert.equal(localDateInput(date.toISOString()), '2027-01-12T17:30');
  assert.equal(parseLocalDateInput('2027-01-12T17:30'), date.toISOString());
  assert.equal(parseLocalDateInput('2027-02-30T12:00'), '');
  assert.equal(parseLocalDateInput(''), '');
  const picked = new Date(2027, 2, 14, 9, 0);
  const merged = new Date(mergePickerDate(date.toISOString(), picked, 'date'));
  assert.deepEqual([merged.getFullYear(), merged.getMonth(), merged.getDate(), merged.getHours(), merged.getMinutes()], [2027, 2, 14, 17, 30]);
});

test('a price check shows its day on the city clock, not the UTC day (QA svc-date-utc)', async () => {
  const { zoneMonthDay } = await import('../src/lib/chilling-date.ts');
  // 2026-12-08 17:30 in Vancouver (UTC-7 from 2026-11-01) is already 12-09 in UTC.
  assert.equal(zoneMonthDay('2026-12-09T00:30:00.000Z', 'America/Vancouver'), '12-08');
  assert.equal(zoneMonthDay('2026-12-09T08:00:00.000Z', 'America/Vancouver'), '12-09');
  assert.equal(zoneMonthDay('2026-12-09T03:30:00Z', 'America/Toronto'), '12-08');
  // A bare day is already a day and never moves.
  assert.equal(zoneMonthDay('2026-12-09', 'America/Vancouver'), '12-09');
});
