import assert from 'node:assert/strict';
import test from 'node:test';
import { bookingConflict, clientIdForPhone, demoClient } from '../src/calendar.js';
import { createCalendarStore } from './calendar-api.js';

const appointment = { date: '2026-12-08', start: 880, locationId: 'center', masterId: 'alina', serviceId: 'brows' };
const book = (phone, details = {}) => ({ type: 'saveVisit', role: 'client', appointment: { ...appointment, ...details }, client: { phone } });
const changeSchedule = (locationId, date, after) => ({
  type: 'submitSchedule', role: 'master', person: 'alina',
  request: { masterId: 'alina', locationId, week: '2026-12-07', changes: [{ date, after }] },
});

test('другой клиент получает конфликт, длительность услуги рассчитывает сервер', async () => {
  const store = createCalendarStore();
  const before = store.snapshot().model.visits.length;
  const tooLong = store.dispatch(book(demoClient.phone, { serviceId: 'manicure', end: 910 }));
  assert.deepEqual(tooLong, { status: 409, error: bookingConflict });

  const otherPhone = '+70000000004';
  const [first, second] = await Promise.all([
    Promise.resolve().then(() => store.dispatch(book(otherPhone))),
    Promise.resolve().then(() => store.dispatch(book(demoClient.phone))),
  ]);
  assert.equal(first.status, 200);
  assert.deepEqual(second, { status: 409, error: bookingConflict });
  const { visits } = store.snapshot().model;
  assert.equal(visits.length, before + 1);
  assert.equal(visits.at(-1).client.id, clientIdForPhone(otherPhone));
  assert.equal(visits.at(-1).end, 910);
});

test('неудачный перенос оставляет исходную запись, отмена освобождает окно', () => {
  const store = createCalendarStore();
  assert.equal(store.dispatch(book(demoClient.phone)).status, 200);
  const visit = store.snapshot().model.visits.at(-1);
  const move = { ...book(demoClient.phone, { start: 930 }), visitId: visit.id };
  assert.equal(store.dispatch(move).status, 409);
  assert.deepEqual(store.snapshot().model.visits.at(-1), visit);
  assert.equal(store.dispatch({ type: 'cancelVisit', role: 'client', visitId: visit.id }).status, 200);
  assert.equal(store.dispatch(book('+70000000004')).status, 200);
});

test('пересечение смен блокирует заявку, а смены встык можно согласовать', () => {
  const store = createCalendarStore();
  const blocked = store.dispatch(changeSchedule('center', '2026-12-10', { start: 600, end: 721 }));
  assert.equal(blocked.status, 409);
  assert.match(blocked.error, /Восточная/);
  assert.equal(store.snapshot().model.requests.length, 0);

  assert.equal(store.dispatch(changeSchedule('center', '2026-12-10', { start: 600, end: 720 })).status, 200);
  const [request] = store.snapshot().model.requests;
  assert.equal(store.dispatch({ type: 'reviewSchedule', role: 'admin', requestId: request.id, approve: true }).status, 200);
  assert.equal(store.snapshot().model.shifts['alina|center|2026-12-10'].end, 720);
});

test('смена на согласовании блокирует пересекающуюся заявку по другой точке', () => {
  const store = createCalendarStore({ visits: [], requests: [], shifts: { 'alina|east|2026-12-10': null } });
  assert.equal(store.dispatch(changeSchedule('center', '2026-12-10', { start: 600, end: 720 })).status, 200);
  const second = store.dispatch(changeSchedule('park', '2026-12-10', { start: 719, end: 900 }));
  assert.equal(second.status, 409);
  assert.match(second.error, /Центр.*согласовании/);
  assert.equal(store.snapshot().model.requests.length, 1);
});
