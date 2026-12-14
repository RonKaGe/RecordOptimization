import { randomUUID } from 'node:crypto';
import {
  bookingConflict, bookingWindows, canChangeVisit, clientIdForPhone, dateLabel, demoClient, getShift, initialModel,
  isFree, masters, mondayOf, normalizePhone, sameShift, scheduleConflicts, services, shiftKey,
  shiftPointConflict, signedInMaster,
} from '../src/calendar.js';

const invalid = (error) => ({ status: 400, error });
const conflict = (error) => ({ status: 409, error });
const validDate = (date) => typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date)
  && new Date(`${date}T00:00:00Z`).toJSON()?.slice(0, 10) === date;
const validShift = (shift) => shift === null || (Number.isInteger(shift?.start) && Number.isInteger(shift.end)
  && shift.start >= 0 && shift.start < shift.end && shift.end < 1440);
const eligibleMaster = (master, point) => Object.hasOwn(masters, master) && masters[master].locations.includes(point);

function saveVisit(model, { appointment, visitId, client, role, point, person, clientId }) {
  const { date, start, serviceId, locationId, masterId } = appointment ?? {};
  const service = Object.hasOwn(services, serviceId) && services[serviceId];
  if (!service || !validDate(date) || !Number.isInteger(start) || !eligibleMaster(masterId, locationId)) {
    return invalid('Проверь дату, время, услугу и мастера.');
  }
  const present = visitId ? model.visits.find(({ id }) => id === visitId) : null;
  if (visitId && (!canChangeVisit(present, role, point, person, clientId) || present.locationId !== locationId
    || present.masterId !== masterId || present.serviceId !== serviceId)) {
    return conflict('Эту запись сейчас нельзя изменить.');
  }
  if (role !== 'client' && (point !== locationId || person !== masterId)) return invalid('Выбери точку и мастера.');
  if (!isFree(bookingWindows(model, date, locationId, masterId, present), start, service.minutes)) {
    return conflict(bookingConflict);
  }
  const details = { date, start, end: start + service.minutes, serviceId, locationId, masterId };
  if (present) {
    return { ...model, visits: model.visits.map((visit) => visit.id === visitId ? { ...visit, ...details } : visit) };
  }
  const phone = typeof client?.phone === 'string' && normalizePhone(client.phone);
  const name = typeof client?.name === 'string' && client.name.trim().slice(0, 80);
  const manual = role !== 'client';
  if (!phone || (manual && !name)) return invalid('Проверь имя и телефон клиента.');
  const visitor = manual ? { name, phone }
    : { id: clientIdForPhone(phone), name: phone === demoClient.phone ? demoClient.name : 'Клиент из демо', phone };
  return { ...model, visits: [...model.visits, { ...details, id: randomUUID(), client: visitor, manual }] };
}

function submitSchedule(model, { request, role }) {
  const { masterId, locationId, week, changes } = request ?? {};
  if (role !== 'master' || masterId !== signedInMaster || !eligibleMaster(masterId, locationId)
    || !validDate(week) || mondayOf(week) !== week || !Array.isArray(changes) || !changes.length
    || changes.some((change) => !validDate(change?.date) || mondayOf(change.date) !== week || !validShift(change.after))) {
    return invalid('Проверь точку, даты и время смен.');
  }
  if (new Set(changes.map(({ date }) => date)).size !== changes.length) return invalid('Оставь одну смену на день.');
  const pending = model.requests.some((item) => item.status === 'pending'
    && item.masterId === masterId && item.locationId === locationId && item.week === week);
  if (pending) return conflict('Заявка на эту неделю уже на согласовании.');
  const updates = changes.map(({ date, after }) => ({ date, before: getShift(model.shifts, date, locationId, masterId), after }))
    .filter(({ before, after }) => !sameShift(before, after));
  if (!updates.length) return conflict('Измени хотя бы одну смену перед отправкой.');
  for (const { date, after } of updates) {
    const reason = after && shiftPointConflict(model, date, locationId, masterId, after);
    if (reason) return conflict(`${dateLabel(date)}. ${reason}`);
  }
  const item = { id: randomUUID(), status: 'pending', masterId, locationId, week, changes: updates };
  return { ...model, requests: [item, ...model.requests] };
}

function reviewSchedule(model, { requestId, approve, comment, role }) {
  if (role !== 'admin') return invalid('Открой согласование от имени администратора.');
  const item = model.requests.find(({ id }) => id === requestId);
  if (item?.status !== 'pending') return conflict('По этой заявке уже принято решение.');
  if (approve && scheduleConflicts(model, item).length) return conflict('Проверь конфликты в заявке перед утверждением.');
  const updates = approve ? Object.fromEntries(item.changes.map(({ date, after }) => [
    shiftKey(item.masterId, item.locationId, date), after,
  ])) : {};
  return {
    ...model, shifts: { ...model.shifts, ...updates },
    requests: model.requests.map((request) => request.id === requestId
      ? { ...request, status: approve ? 'approved' : 'returned', comment: typeof comment === 'string' ? comment.slice(0, 180) : '' }
      : request),
  };
}

function applyCommand(model, command) {
  const { type, role, point, person, visitId, clientId } = command ?? {};
  if (!['client', 'admin', 'master'].includes(role) || (role === 'master' && person !== signedInMaster)) {
    return invalid('Проверь выбранную роль.');
  }
  if (type === 'saveVisit') return saveVisit(model, command);
  if (type === 'submitSchedule') return submitSchedule(model, command);
  if (type === 'reviewSchedule') return reviewSchedule(model, command);
  if (type === 'cancelVisit') {
    const visit = model.visits.find(({ id }) => id === visitId);
    if (!canChangeVisit(visit, role, point, person, clientId)) return conflict('Эту запись сейчас нельзя отменить.');
    return { ...model, visits: model.visits.filter(({ id }) => id !== visitId) };
  }
  return invalid('Неизвестное действие календаря.');
}

export function createCalendarStore(seed = initialModel()) {
  let model = seed;
  let revision = Date.now();
  return {
    snapshot: () => ({ model, revision }),
    dispatch(command) {
      const result = applyCommand(model, command);
      if (result.error) return result;
      model = result;
      revision = Math.max(Date.now(), revision + 1);
      return { status: 200 };
    },
  };
}

function registerCalendarApi(server) {
  const store = createCalendarStore();
  server.middlewares.use('/api/calendar', async (request, response) => {
    let result = { status: 200 };
    if (request.method === 'POST') {
      try {
        let body = '';
        for await (const chunk of request) {
          body += chunk;
          if (body.length > 16384) throw new Error('Request too large');
        }
        result = store.dispatch(JSON.parse(body));
      } catch {
        result = invalid('Не удалось прочитать данные календаря.');
      }
    } else if (request.method !== 'GET') {
      result = { status: 405, error: 'Действие недоступно.' };
    }
    response.writeHead(result.status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    response.end(JSON.stringify({ ...store.snapshot(), error: result.error }));
  });
}

export function calendarApi() {
  return { name: 'calendar-api', configureServer: registerCalendarApi, configurePreviewServer: registerCalendarApi };
}
