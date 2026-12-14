export const locations = {
  center: { organization: 'Студия «Линия»', name: 'Центр' },
  park: { organization: 'Студия «Линия»', name: 'У парка' },
  east: { organization: 'Студия «Форма»', name: 'Восточная' },
};

export const masters = {
  alina: { name: 'Алина Соколова', locations: ['center', 'park', 'east'], phone: '+70000000009' },
  mikhail: { name: 'Михаил Орлов', locations: ['center'], phone: '+70000000008' },
};

export const services = {
  brows: { name: 'Коррекция бровей', minutes: 30 },
  manicure: { name: 'Маникюр', minutes: 60 },
  coating: { name: 'Маникюр с покрытием', minutes: 90 },
};

export const signedInMaster = 'alina';
export const demoClient = { id: 'maria', name: 'Мария Тестовая', phone: '+70000000003' };
export const demoNow = { date: '2026-12-07', minute: 660 };
export const demoSmsCode = '123456';
export const bookingConflict = 'Это время уже недоступно. Выбери другое окно или услугу.';
export const anyMaster = 'any';
export const initialDate = '2026-12-08';
export const weekdays = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

const regularShift = { start: 600, end: 1080 };
const centerExceptions = new Set(['2026-12-10', '2026-12-23', '2026-12-24']);
const days = [1, 0, 2, 1, 3, 0, 0, 1, 2, 0, 4, 0, 0, 0, 2, 1, 3, 2, 0, 0, 1, 0, 2, 1, 4, 0, 0, 3, 1, 0, 2];
const templates = [
  [],
  [[660, 60], [930, 90]],
  [[600, 60], [660, 60], [750, 90], [840, 60], [930, 90]],
  [[600, 90], [690, 90], [780, 90], [870, 90], [960, 60], [1020, 60]],
  [[600, 90], [690, 60], [750, 90], [840, 90], [960, 60], [1020, 60]],
];
const names = ['Анна К.', 'Виктория Л.', 'Елена М.', 'Ольга С.', 'Павел Р.', 'Дарья В.'];
const serviceByDuration = { 30: 'brows', 60: 'manicure', 90: 'coating' };

const asDate = (date) => new Date(`${date}T00:00:00Z`);
const iso = (date) => date.toISOString().slice(0, 10);
const capitalize = (value) => value[0].toUpperCase() + value.slice(1);
const dateFormat = new Intl.DateTimeFormat('ru-RU', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
const shortFormat = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', timeZone: 'UTC' });
const monthFormat = new Intl.DateTimeFormat('ru-RU', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const rangeFormat = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const minuteWords = new Intl.PluralRules('ru');

export const dateLabel = (date) => capitalize(dateFormat.format(asDate(date)));
export const shortDate = (date) => shortFormat.format(asDate(date));
export const monthLabel = (date) => capitalize(monthFormat.format(asDate(date)));
export const weekLabel = (start) => rangeFormat.formatRange(asDate(start), asDate(addDays(start, 6)));
export const dayNumber = (date) => asDate(date).getUTCDate();
export const monthNumber = (date) => asDate(date).getUTCMonth();
export const clock = (minute) => `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
export const timeRange = (start, end) => `${clock(start)}–${clock(end)}`;
export const duration = ({ start, end }) => end - start;
export const shiftLabel = (shift) => shift ? timeRange(shift.start, shift.end) : 'Нет смены';
export const shiftKey = (person, point, date) => `${person}|${point}|${date}`;
export const clientIdForPhone = (phone) => phone === demoClient.phone ? demoClient.id : `phone:${phone}`;
export const ownVisit = (visit, clientId = demoClient.id) => visit.client.id === clientId;
export const loadTone = (load) => load < 50 ? 'low' : load < 80 ? 'medium' : 'high';
export const pointLabel = (id) => `${locations[id].organization} · ${locations[id].name}`;
export const pointMasters = (id) => Object.keys(masters).filter((person) => masters[person].locations.includes(id));
export const sameShift = (a, b) => a?.start === b?.start && a?.end === b?.end;
export const serviceLabel = ({ name, minutes }) => `${name} · ${minutes} мин`;

export function minutesLabel(minutes) {
  const word = { one: 'минута', few: 'минуты', many: 'минут', other: 'минут' }[minuteWords.select(minutes)];
  return `${minutes} ${word}`;
}

export function addDays(date, count) {
  const shifted = asDate(date);
  shifted.setUTCDate(shifted.getUTCDate() + count);
  return iso(shifted);
}

function monthStart(date, offset = 0) {
  const value = asDate(date);
  return iso(new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth() + offset, 1)));
}

export function mondayOf(date) {
  return addDays(date, -((asDate(date).getUTCDay() + 6) % 7));
}

export function movePeriod(date, view, offset) {
  if (view === 'week') return addDays(date, offset * 7);
  const next = monthStart(date, offset);
  const lastDay = dayNumber(addDays(monthStart(next, 1), -1));
  return addDays(next, Math.min(lastDay, dayNumber(date)) - 1);
}

export function periodDays(date, view) {
  const first = mondayOf(view === 'month' ? monthStart(date) : date);
  const last = view === 'month' ? addDays(monthStart(date, 1), -1) : addDays(first, 6);
  const count = 7 * Math.ceil(((asDate(last) - asDate(first)) / 86400000 + 1) / 7);
  return Array.from({ length: count }, (_, index) => addDays(first, index));
}

export function minutesUntil(date, start) {
  return (asDate(date) - asDate(demoNow.date)) / 60000 + start - demoNow.minute;
}

export function canChangeVisit(visit, role, point, person, clientId) {
  if (!visit || minutesUntil(visit.date, visit.start) <= 0) return false;
  if (role === 'client') return ownVisit(visit, clientId) && minutesUntil(visit.date, visit.start) >= 1440;
  return (role === 'master' || role === 'admin') && visit.locationId === point && visit.masterId === person;
}

export function normalizePhone(value) {
  const phone = value.trim();
  if (!/^\+?[\d ().-]+$/.test(phone)) return null;
  const digits = phone.replace(/\D/g, '');
  if (digits.length === 10) return `+7${digits}`;
  return /^[78]\d{10}$/.test(digits) ? `+7${digits.slice(1)}` : null;
}

export function parseTime(value) {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) return null;
  const [hours, minutes] = value.split(':').map(Number);
  return hours * 60 + minutes;
}

export function getShift(overrides, date, locationId, person) {
  if (!masters[person]?.locations.includes(locationId)) return null;
  const key = shiftKey(person, locationId, date);
  if (Object.hasOwn(overrides, key)) return overrides[key];
  const weekday = asDate(date).getUTCDay();
  const workday = weekday >= 1 && weekday <= 5;
  if (person === 'mikhail') return workday ? regularShift : null;
  if (locationId === 'center') return workday && !centerExceptions.has(date) ? regularShift : null;
  if (locationId === 'park') {
    if (date === '2026-12-08') return { start: 1020, end: 1200 };
    if (weekday === 6 || date === '2026-12-23') return { start: 660, end: 1020 };
    return null;
  }
  return ['2026-12-10', '2026-12-24'].includes(date) || weekday === 0 ? { start: 720, end: 1080 } : null;
}

function intersect(first, second) {
  const start = Math.max(first.start, second.start);
  const end = Math.min(first.end, second.end);
  return end > start ? { start, end } : null;
}

function merge(intervals) {
  const result = [];
  for (const interval of [...intervals].sort((a, b) => a.start - b.start)) {
    const previous = result.at(-1);
    if (previous && interval.start <= previous.end) previous.end = Math.max(previous.end, interval.end);
    else result.push({ ...interval });
  }
  return result;
}

function subtract(range, occupied) {
  let cursor = range.start;
  const free = [];
  for (const conflict of merge(occupied.map((interval) => intersect(range, interval)).filter(Boolean))) {
    if (cursor < conflict.start) free.push({ start: cursor, end: conflict.start });
    cursor = conflict.end;
  }
  if (cursor < range.end) free.push({ start: cursor, end: range.end });
  return free;
}

export function dayForMaster(model, date, point, person, ignoredId) {
  const shift = getShift(model.shifts, date, point, person);
  const dayVisits = model.visits.filter((visit) => visit.date === date && visit.masterId === person && visit.id !== ignoredId);
  const visits = dayVisits.filter((visit) => visit.locationId === point);
  if (!shift) return { shift, visits, free: [], blocked: [], load: null };
  const otherShifts = masters[person].locations.filter((id) => id !== point)
    .map((id) => getShift(model.shifts, date, id, person)).filter(Boolean);
  const otherVisits = dayVisits.filter((visit) => visit.locationId !== point);
  const blocked = merge([...otherShifts, ...otherVisits].map((interval) => intersect(shift, interval)).filter(Boolean));
  const free = subtract(shift, [...visits, ...blocked]);
  const bookedMinutes = merge(visits.map((visit) => intersect(shift, visit)).filter(Boolean))
    .reduce((sum, visit) => sum + duration(visit), 0);
  return {
    shift, visits, free, blocked: blocked.flatMap((interval) => subtract(interval, visits)),
    load: Math.floor(bookedMinutes * 100 / duration(shift)),
  };
}

export function calendarDay(model, date, point, person) {
  if (person !== anyMaster) return dayForMaster(model, date, point, person);
  const allDays = pointMasters(point).map((id) => ({ id, day: dayForMaster(model, date, point, id) }));
  return {
    shift: allDays.some(({ day }) => Boolean(day.shift)),
    visits: allDays.flatMap(({ day }) => day.visits),
    free: allDays.flatMap(({ id, day }) => day.free.map((interval) => ({ ...interval, masterId: id }))),
    blocked: [],
  };
}

export function eligibleWindows(day, role, serviceId) {
  if (role !== 'client') return day.free;
  const minutes = services[serviceId].minutes;
  return day.free.filter((window) => duration(window) >= minutes);
}

export function bookingWindows(model, date, point, person, movingVisit) {
  if (!date || (movingVisit && date < demoNow.date)) return [];
  const { free } = dayForMaster(model, date, point, person, movingVisit?.id);
  if (!movingVisit || date !== demoNow.date) return free;
  return free.filter(({ end }) => end > demoNow.minute + 1)
    .map(({ start, end }) => ({ start: Math.max(start, demoNow.minute + 1), end }));
}

export function isFree(windows, start, minutes) {
  return start !== null && windows.some((window) => start >= window.start && start + minutes <= window.end);
}

export function nearestStart(windows, wanted, minutes) {
  let nearest = null;
  for (const window of windows) {
    if (duration(window) < minutes) continue;
    const candidate = Math.max(window.start, Math.min(wanted, window.end - minutes));
    if (nearest === null || Math.abs(candidate - wanted) < Math.abs(nearest - wanted)) nearest = candidate;
  }
  return nearest;
}

export function shiftPointConflict(model, date, locationId, masterId, proposedShift, ignoredRequestId) {
  for (const point of masters[masterId].locations) {
    if (point === locationId) continue;
    const shift = getShift(model.shifts, date, point, masterId);
    const overlap = shift && intersect(proposedShift, shift);
    if (overlap) return `Пересечение ${shiftLabel(overlap)} со сменой в точке «${locations[point].name}» (${shiftLabel(shift)}).`;
    const proposed = model.requests
      .filter((request) => request.id !== ignoredRequestId && request.status === 'pending'
        && request.masterId === masterId && request.locationId === point)
      .flatMap((request) => request.changes)
      .find((change) => change.date === date && change.after && intersect(proposedShift, change.after));
    if (proposed) return `Смена в точке «${locations[point].name}» (${shiftLabel(proposed.after)}) пересекается с твоей сменой и уже на согласовании.`;
  }
  return '';
}

export function scheduleConflicts(model, request) {
  const conflicts = [];
  for (const { date, after } of request.changes) {
    const label = dateLabel(date);
    const visits = model.visits.filter((visit) => visit.date === date && visit.masterId === request.masterId);
    for (const visit of visits) {
      const interval = timeRange(visit.start, visit.end);
      if (visit.locationId === request.locationId) {
        if (!after || after.start > visit.start || after.end < visit.end) conflicts.push(`${label}: визит на ${interval} выпадет из смены.`);
      } else if (after && intersect(after, visit)) {
        conflicts.push(`${label}: визит ${interval} в точке «${locations[visit.locationId].name}».`);
      }
    }
    if (!after) continue;
    const conflict = shiftPointConflict(model, date, request.locationId, request.masterId, after, request.id);
    if (conflict) conflicts.push(`${label}. ${conflict}`);
  }
  return conflicts;
}

export function initialModel() {
  const visits = days.flatMap((template, index) => {
    const date = addDays('2026-12-01', index);
    if (!getShift({}, date, 'center', signedInMaster)) return [];
    return templates[template].map(([start, minutes], number) => ({
      date, masterId: signedInMaster, locationId: 'center', start, end: start + minutes,
      serviceId: serviceByDuration[minutes],
      client: index === 7 && number === 0 ? demoClient : { name: names[number] },
    }));
  });
  visits.push(
    { date: '2026-12-07', masterId: 'alina', locationId: 'center', start: 900, end: 930, serviceId: 'brows', client: demoClient },
    { date: '2026-12-08', masterId: 'alina', locationId: 'park', start: 1110, end: 1170, serviceId: 'manicure', client: { name: 'Кира А.' } },
    { date: '2026-12-08', masterId: 'alina', locationId: 'park', start: 1170, end: 1200, serviceId: 'brows', client: demoClient },
    { date: '2026-12-10', masterId: 'alina', locationId: 'east', start: 780, end: 870, serviceId: 'coating', client: { name: 'Алексей В.' } },
    { date: '2026-12-08', masterId: 'mikhail', locationId: 'center', start: 675, end: 735, serviceId: 'manicure', client: { name: 'Надежда Б.' } },
    { date: '2026-12-08', masterId: 'mikhail', locationId: 'center', start: 865, end: 925, serviceId: 'manicure', client: { name: 'Денис К.' } },
  );
  return { visits: visits.map((visit, index) => ({ ...visit, id: `seed-${index + 1}` })), shifts: {}, requests: [] };
}
