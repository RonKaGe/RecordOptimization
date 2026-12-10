import React, { useRef, useState } from 'react';
import { BookingModal, CheckoutModal, VisitModal } from './Booking.jsx';
import { Calendar, MyVisits, Switch } from './Calendar.jsx';
import { AdminApprovals, ScheduleEditor } from './Schedule.jsx';
import {
  anyMaster, bookingWindows, canChangeVisit, clock, demoClient, demoNow, initialDate, initialModel,
  isFree, locations, masters, mondayOf, pointLabel, pointMasters, scheduleConflicts, serviceLabel,
  services, shiftKey, shortDate, signedInMaster, timeRange,
} from './calendar.js';

const roles = [['client', 'Клиент'], ['master', 'Мастер'], ['admin', 'Админ']];
const sections = {
  client: [['calendar', 'Календарь'], ['visits', 'Мои записи']],
  master: [['calendar', 'Календарь'], ['schedule', 'График']],
  admin: [['calendar', 'Календарь'], ['approvals', 'Согласование графика']],
};
const sectionLabels = { client: 'Раздел клиента', master: 'Раздел мастера', admin: 'Раздел администратора' };
const masterLocations = masters[signedInMaster].locations;
const organizations = [...new Set(masterLocations.map((id) => locations[id].organization))];

function PointSelect({ value, onChange }) {
  return (
    <label>Точка<select value={value} onChange={(event) => onChange(event.target.value)}>
      {Object.keys(locations).map((id) => <option key={id} value={id}>{pointLabel(id)}</option>)}
    </select></label>
  );
}

function MasterSelect({ point, value, onChange, includeAny }) {
  return (
    <label>Мастер<select value={value} onChange={(event) => onChange(event.target.value)}>
      {includeAny && <option value={anyMaster}>Любой мастер</option>}
      {pointMasters(point).map((id) => <option key={id} value={id}>{masters[id].name}</option>)}
    </select></label>
  );
}

function RoleFilters({ role, filters, onChange }) {
  const { point, person, serviceId } = filters;
  if (role === 'master') {
    const organization = locations[point].organization;
    return (
      <div className="filters" id="master-filters">
        <label>Организация<select value={organization} onChange={(event) => {
          const nextPoint = masterLocations.find((id) => locations[id].organization === event.target.value);
          onChange({ ...filters, point: nextPoint });
        }}>
          {organizations.map((name) => <option key={name}>{name}</option>)}
        </select></label>
        <label>Точка<select value={point} onChange={(event) => onChange({ ...filters, point: event.target.value })}>
          {masterLocations.filter((id) => locations[id].organization === organization)
            .map((id) => <option key={id} value={id}>{locations[id].name}</option>)}
        </select></label>
      </div>
    );
  }

  function changePoint(nextPoint) {
    const matching = pointMasters(nextPoint);
    const preferred = role === 'client' && person === anyMaster || matching.includes(person);
    const fallback = role === 'client' ? anyMaster : matching[0];
    onChange({ ...filters, point: nextPoint, person: preferred ? person : fallback });
  }

  const client = role === 'client';
  return (
    <div className="filters" id={client ? 'client-filters' : 'admin-filters'}>
      <PointSelect value={point} onChange={changePoint} />
      <MasterSelect point={point} value={person} includeAny={client} onChange={(id) => onChange({ ...filters, person: id })} />
      {client && <label>Услуга<select value={serviceId} onChange={(event) => onChange({ ...filters, serviceId: event.target.value })}>
        {Object.entries(services).map(([id, service]) => <option key={id} value={id}>{serviceLabel(service)}</option>)}
      </select></label>}
    </div>
  );
}

export default function App() {
  const [model, setModel] = useState(initialModel);
  const [role, setRole] = useState('master');
  const [date, setDate] = useState(initialDate);
  const [view, setView] = useState('month');
  const [activeSections, setSections] = useState({ master: 'calendar', admin: 'calendar', client: 'calendar' });
  const [filtersByRole, setFilters] = useState({
    master: { point: 'center', person: signedInMaster },
    admin: { point: 'center', person: signedInMaster },
    client: { point: 'center', person: signedInMaster, serviceId: 'brows' },
  });
  const [week, setWeek] = useState(() => mondayOf(initialDate));
  const [drafts, setDrafts] = useState({});
  const [modal, setModal] = useState(null);
  const [message, setMessage] = useState('');
  const ids = useRef(0);

  const section = activeSections[role];
  const filters = filtersByRole[role];
  const { point, person } = filters;
  const scheduleScope = shiftKey(signedInMaster, point, week);
  const context = section === 'visits' ? demoClient.name : section === 'approvals' ? 'Администратор · заявки по точкам'
    : role === 'master' ? `${pointLabel(point)} · ${masters[signedInMaster].name}` : pointLabel(point);

  function changeSection(next) {
    setSections((current) => ({ ...current, [role]: next }));
    if (role === 'master' && next === 'schedule' && section !== next) setWeek(mondayOf(date));
    setMessage('');
  }

  function openBooking(start, selectedMaster) {
    setModal({ type: 'booking', draft: { date, start, masterId: selectedMaster, locationId: point, serviceId: filters.serviceId ?? filtersByRole.client.serviceId } });
  }

  function moveVisit(visit) {
    if (!canChangeVisit(visit, role, point, person)) return;
    setModal({ type: 'booking', draft: { ...visit, movingVisit: visit } });
  }

  function cancelVisit(visit) {
    if (!canChangeVisit(visit, role, point, person)) return;
    setModel((current) => ({ ...current, visits: current.visits.filter(({ id }) => id !== visit.id) }));
    setMessage(`Запись на ${timeRange(visit.start, visit.end)} отменена.`);
    setModal(null);
  }

  function saveVisit(appointment, previous, client, manual = false) {
    const { date: visitDate, locationId, masterId, start, end } = appointment;
    const present = previous && model.visits.find(({ id }) => id === previous.id);
    if (previous && !canChangeVisit(present, role, point, person)) return 'Эту запись сейчас нельзя изменить.';
    const windows = bookingWindows(model, visitDate, locationId, masterId, present);
    if (!isFree(windows, start, end - start)) return 'Это время уже занято. Вернись к выбору времени.';
    if (present) {
      setModel((current) => ({ ...current, visits: current.visits.map((visit) => visit.id === present.id ? { ...visit, ...appointment } : visit) }));
      if (section !== 'visits') setDate(visitDate);
      setMessage(`Запись перенесена на ${timeRange(start, end)}.`);
    } else {
      const visit = { ...appointment, id: `visit-${++ids.current}`, client, manual };
      setModel((current) => ({ ...current, visits: [...current.visits, visit] }));
      setMessage(`Добавлена запись на ${timeRange(start, end)}.`);
    }
    return '';
  }

  function submitSchedule(request) {
    const id = `request-${++ids.current}`;
    setModel((current) => ({ ...current, requests: [{ ...request, id, status: 'pending' }, ...current.requests] }));
  }

  function reviewSchedule(request, approve, comment) {
    const existing = model.requests.find(({ id }) => id === request.id);
    if (existing?.status !== 'pending') return 'По этой заявке уже принято решение.';
    if (approve && scheduleConflicts(model, existing).length) return 'Проверь конфликты в заявке перед утверждением.';
    setModel((current) => {
      const updates = approve ? Object.fromEntries(existing.changes.map(({ date: shiftDate, after }) => [
        shiftKey(existing.masterId, existing.locationId, shiftDate), after,
      ])) : {};
      return {
        ...current, shifts: { ...current.shifts, ...updates },
        requests: current.requests.map((item) => item.id === existing.id
          ? { ...item, comment, status: approve ? 'approved' : 'returned' } : item),
      };
    });
    if (approve) {
      const key = shiftKey(existing.masterId, existing.locationId, existing.week);
      setDrafts((current) => { const next = { ...current }; delete next[key]; return next; });
    }
    return approve ? 'График утверждён. Календарь обновлён.' : 'Заявка возвращена мастеру на доработку.';
  }

  return (
    <>
      <header className="masthead"><div className="masthead-inner">
        <span className="demo">Демо · {shortDate(demoNow.date)}, {clock(demoNow.minute)}</span>
      </div></header>
      <main>
        <div className="page-heading">
          <div><h1>Календарь</h1><p className="subtitle" id="calendar-context">{context}</p></div>
          <Switch label="Представление календаря" options={roles} value={role} onChange={(next) => {
            if (next !== role) { setRole(next); setMessage(''); }
          }} />
        </div>
        <Switch label={sectionLabels[role]} className="section-switch" options={sections[role]} value={section} onChange={changeSection} />
        {(section === 'calendar' || section === 'schedule') && <RoleFilters role={role} filters={filters} onChange={(next) => {
          setFilters((current) => ({ ...current, [role]: next })); setMessage('');
        }} />}
        {section === 'calendar' && (
          <Calendar model={model} date={date} view={view} role={role} point={point} person={person} serviceId={filters.serviceId}
            message={message} onView={setView} onSelect={(next) => { setDate(next); setMessage(''); }}
            onBook={openBooking} onVisit={(visit) => setModal({ type: 'visit', visit })} />
        )}
        {section === 'visits' && <MyVisits visits={model.visits} message={message} onVisit={(visit) => setModal({ type: 'visit', visit })} />}
        {section === 'schedule' && <ScheduleEditor key={scheduleScope} model={model} point={point} week={week}
          draft={drafts[scheduleScope] ?? {}} onWeek={setWeek} onSubmit={submitSchedule}
          onDraft={(draft) => setDrafts((current) => ({ ...current, [scheduleScope]: draft }))} />}
        {section === 'approvals' && <AdminApprovals model={model} onReview={reviewSchedule} />}
      </main>
      {modal?.type === 'visit' && <VisitModal visit={modal.visit} role={role} point={point} person={person}
        onClose={() => setModal(null)} onMove={moveVisit} onCancel={cancelVisit} />}
      {modal?.type === 'booking' && <BookingModal model={model} draft={modal.draft} role={role} onClose={() => setModal(null)}
        onCheckout={(appointment) => setModal({ type: 'checkout', appointment })}
        onSave={(appointment, previous, client) => {
          const error = saveVisit(appointment, previous, client, !previous);
          if (!error) setModal(null);
          return error;
        }} />}
      {modal?.type === 'checkout' && <CheckoutModal appointment={modal.appointment} onClose={() => setModal(null)}
        onBack={() => setModal({ type: 'booking', draft: modal.appointment })}
        onConfirm={(appointment, client) => saveVisit(appointment, null, client)}
        onDone={() => { setModal(null); changeSection('visits'); }} />}
    </>
  );
}
