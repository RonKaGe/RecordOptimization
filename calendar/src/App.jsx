import React, { useState } from 'react';
import { BookingModal, CheckoutModal, VisitModal } from './Booking.jsx';
import { Calendar, MyVisits, Switch } from './Calendar.jsx';
import { AdminApprovals, ScheduleEditor } from './Schedule.jsx';
import {
  anyMaster, canChangeVisit, clientIdForPhone, clock, demoClient, demoNow, initialDate,
  locations, masters, mondayOf, pointLabel, pointMasters, serviceLabel,
  services, shiftKey, shortDate, signedInMaster, timeRange,
} from './calendar.js';
import { useCalendar } from './useCalendar.js';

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
  const { model, offline, send } = useCalendar();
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
  const [clientId, setClientId] = useState(() => sessionStorage.getItem('calendar-client-id') || demoClient.id);

  const section = activeSections[role];
  const filters = filtersByRole[role];
  const { point, person } = filters;
  const scheduleScope = shiftKey(signedInMaster, point, week);
  const context = section === 'visits' ? (clientId === demoClient.id ? demoClient.name : 'Клиент из демо')
    : section === 'approvals' ? 'Администратор · заявки по точкам'
    : role === 'master' ? `${pointLabel(point)} · ${masters[signedInMaster].name}` : pointLabel(point);
  const selectedVisit = modal?.type === 'visit' && model.visits.find(({ id }) => id === modal.visit.id);

  function sendAction(type, data) {
    return send({ type, role, point, person, clientId, ...data });
  }

  function changeSection(next) {
    setSections((current) => ({ ...current, [role]: next }));
    if (role === 'master' && next === 'schedule' && section !== next) setWeek(mondayOf(date));
    setMessage('');
  }

  function openBooking(start, selectedMaster) {
    setModal({ type: 'booking', draft: { date, start, masterId: selectedMaster, locationId: point, serviceId: filters.serviceId ?? filtersByRole.client.serviceId } });
  }

  function moveVisit(visit) {
    if (!canChangeVisit(visit, role, point, person, clientId)) return;
    setModal({ type: 'booking', draft: { ...visit, movingVisit: visit } });
  }

  async function cancelVisit(visit) {
    const error = await sendAction('cancelVisit', { visitId: visit.id });
    if (error) return error;
    setMessage(`Запись на ${timeRange(visit.start, visit.end)} отменена.`);
    setModal(null);
    return '';
  }

  async function saveVisit(appointment, previous, client) {
    const error = await sendAction('saveVisit', { appointment, visitId: previous?.id, client });
    if (error) return error;
    const { date: visitDate, start, end } = appointment;
    if (previous) {
      if (section !== 'visits') setDate(visitDate);
      setMessage(`Запись перенесена на ${timeRange(start, end)}.`);
    } else {
      if (role === 'client') {
        const nextClient = clientIdForPhone(client.phone);
        sessionStorage.setItem('calendar-client-id', nextClient);
        setClientId(nextClient);
      }
      setMessage(`Добавлена запись на ${timeRange(start, end)}.`);
    }
    return '';
  }

  function submitSchedule(request) {
    return sendAction('submitSchedule', { request });
  }

  async function reviewSchedule(request, approve, comment) {
    const error = await sendAction('reviewSchedule', { requestId: request.id, approve, comment });
    if (error) return error;
    if (approve) {
      const key = shiftKey(request.masterId, request.locationId, request.week);
      setDrafts((current) => { const next = { ...current }; delete next[key]; return next; });
    }
    return '';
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
        {offline && <p className="feedback checkout-error" role="status">Связь потеряна. Свободные окна могут быть неактуальны.</p>}
        {(section === 'calendar' || section === 'schedule') && <RoleFilters role={role} filters={filters} onChange={(next) => {
          setFilters((current) => ({ ...current, [role]: next })); setMessage('');
        }} />}
        {section === 'calendar' && (
          <Calendar model={model} date={date} view={view} role={role} point={point} person={person} clientId={clientId} serviceId={filters.serviceId}
            message={message} onView={setView} onSelect={(next) => { setDate(next); setMessage(''); }}
            onBook={openBooking} onVisit={(visit) => setModal({ type: 'visit', visit })} />
        )}
        {section === 'visits' && <MyVisits visits={model.visits} clientId={clientId} message={message} onVisit={(visit) => setModal({ type: 'visit', visit })} />}
        {section === 'schedule' && <ScheduleEditor key={scheduleScope} model={model} point={point} week={week}
          draft={drafts[scheduleScope] ?? {}} onWeek={setWeek} onSubmit={submitSchedule}
          onDraft={(draft) => setDrafts((current) => ({ ...current, [scheduleScope]: draft }))} />}
        {section === 'approvals' && <AdminApprovals model={model} onReview={reviewSchedule} />}
      </main>
      {modal?.type === 'visit' && <VisitModal visit={selectedVisit || modal.visit} exists={Boolean(selectedVisit)} role={role} point={point} person={person} clientId={clientId}
        onClose={() => setModal(null)} onMove={moveVisit} onCancel={cancelVisit} />}
      {modal?.type === 'booking' && <BookingModal model={model} draft={modal.draft} role={role} onClose={() => setModal(null)}
        onCheckout={(appointment) => setModal({ type: 'checkout', appointment })}
        onSave={async (appointment, previous, client) => {
          const error = await saveVisit(appointment, previous, client);
          if (!error) setModal(null);
          return error;
        }} />}
      {modal?.type === 'checkout' && <CheckoutModal model={model} appointment={modal.appointment} onClose={() => setModal(null)}
        onBack={() => setModal({ type: 'booking', draft: { ...modal.appointment, fromCheckout: true } })}
        onConfirm={(appointment, client) => saveVisit(appointment, null, client)}
        onDone={() => { setModal(null); changeSection('visits'); }} />}
    </>
  );
}
