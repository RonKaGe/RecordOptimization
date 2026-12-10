import assert from 'node:assert/strict';
import test from 'node:test';
import {
  anyMaster, bookingWindows, calendarDay, canChangeVisit, dayForMaster, eligibleWindows, initialModel, isFree,
  minutesUntil, periodDays, scheduleConflicts, shiftKey,
} from './calendar.js';

test('граница 24 часов допускает действие клиента', () => {
  const { visits } = initialModel();
  const future = visits.find((visit) => visit.client.id === 'maria' && visit.date === '2026-12-08' && visit.locationId === 'center');
  assert.equal(minutesUntil(future.date, future.start), 1440);
  assert.equal(canChangeVisit(future, 'client', 'park', anyMaster), true);
  assert.equal(canChangeVisit({ ...future, start: future.start - 1 }, 'client', 'center', 'alina'), false);
  assert.equal(canChangeVisit({ ...future, start: future.start - 1 }, 'admin', 'center', 'alina'), true);
  assert.equal(canChangeVisit(future, 'master', 'center', 'mikhail'), false);
});

test('доступность вычисляется для одного мастера и учитывает его другие точки', () => {
  const model = initialModel();
  const day = dayForMaster(model, '2026-12-08', 'center', 'alina');
  assert.equal(day.load, 31);
  assert.equal(isFree(day.free, 880, 30), true);
  assert.equal(isFree(day.free, 880, 60), false);
  assert.equal(isFree(day.free, 1020, 30), false);
  assert.equal(day.visits.some(({ masterId }) => masterId !== 'alina'), false);
  const merged = calendarDay(model, '2026-12-08', 'center', anyMaster);
  const matching = eligibleWindows(merged, 'client', 'coating');
  assert.deepEqual([...new Set(matching.map((window) => window.masterId))], ['alina', 'mikhail']);
  assert.equal(matching.some(({ start }) => start === 600), false);
});

test('перенос освобождает исходный интервал для проверки только у нужного мастера', () => {
  const model = initialModel();
  const visit = model.visits.find(({ date, locationId, start }) => date === '2026-12-08' && locationId === 'park' && start === 1170);
  assert.equal(isFree(bookingWindows(model, visit.date, visit.locationId, visit.masterId, visit), 1170, 30), true);
  assert.equal(isFree(bookingWindows(model, visit.date, visit.locationId, visit.masterId, visit), 1040, 30), false);
});

test('согласование учитывает существующие визиты и пересечения смен', () => {
  const model = initialModel();
  const request = { masterId: 'alina', locationId: 'center', changes: [{ date: '2026-12-10', after: { start: 600, end: 720 } }] };
  assert.deepEqual(scheduleConflicts(model, request), []);
  assert.equal(dayForMaster(model, '2026-12-10', 'center', 'alina').shift, null);
  model.shifts[shiftKey('alina', 'center', '2026-12-10')] = request.changes[0].after;
  assert.deepEqual(dayForMaster(model, '2026-12-10', 'center', 'alina').free, [{ start: 600, end: 720 }]);
  const conflict = { masterId: 'alina', locationId: 'center', changes: [
    { date: '2026-12-08', after: { start: 600, end: 960 } }, { date: '2026-12-10', after: { start: 600, end: 780 } },
  ] };
  const reasons = scheduleConflicts(model, conflict);
  assert.equal(reasons.some((reason) => reason.includes('15:30–17:00')), true);
  assert.equal(reasons.some((reason) => reason.includes('12:00–13:00')), true);
});

test('календарь показывает полные недели на стыке месяцев', () => {
  const month = periodDays('2026-12-08', 'month');
  assert.equal(month[0], '2026-11-30');
  assert.equal(month.at(-1), '2027-01-03');
  assert.deepEqual(periodDays('2026-12-08', 'week').slice(-2), ['2026-12-12', '2026-12-13']);
});
