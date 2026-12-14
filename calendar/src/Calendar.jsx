import React from 'react';
import {
  anyMaster, calendarDay, dateLabel, dayNumber, duration, eligibleWindows, loadTone, masters,
  minutesLabel, minutesUntil, mondayOf, monthLabel, monthNumber, movePeriod, ownVisit,
  periodDays, pointLabel, services, shiftLabel, timeRange, weekdays, weekLabel,
} from './calendar.js';

const staffLegend = [['low', '0–49%'], ['medium', '50–79%'], ['high', '80–100%'], ['closed', 'Нет смены']];
const clientLegend = [['available', 'Есть окна'], ['busy', 'Нет окон'], ['closed', 'Нет смены']];

export function Switch({ label, options, value, onChange, className = '' }) {
  return (
    <div className={`view-switch ${className}`} role="group" aria-label={label}>
      {options.map(([id, name]) => (
        <button key={id} type="button" aria-pressed={value === id} onClick={() => onChange(id)}>{name}</button>
      ))}
    </div>
  );
}

export function Chip({ tone, children }) {
  return <span className="chip" data-tone={tone}><span className="dot" aria-hidden="true" /><span className="cell-label">{children}</span></span>;
}

function DayTile({ date, selected, view, day, role, clientId, serviceId, onSelect }) {
  const client = role === 'client';
  const outside = view === 'month' && monthNumber(date) !== monthNumber(selected);
  const mine = client && day.visits.some((visit) => ownVisit(visit, clientId));
  const access = eligibleWindows(day, role, serviceId).length ? 'Есть окна' : 'Нет окон';
  const clientTone = access === 'Есть окна' ? 'available' : 'busy';
  const tone = !day.shift ? 'closed' : client ? clientTone : loadTone(day.load);
  const label = !day.shift ? 'Нет смены' : client ? access : `${day.load}%`;
  const description = day.shift && !client ? `Загрузка ${day.load}%. ${access}` : label;

  return (
    <button type="button" className={`day${outside ? ' outside' : ''}`} data-date={date} data-tone={tone}
      aria-pressed={date === selected} aria-label={`${dateLabel(date)}. ${description}${mine ? '. Моя запись' : ''}`} onClick={() => onSelect(date)}>
      <span className="day-number">{dayNumber(date)}</span>
      <Chip tone={tone}>{label}</Chip>
      {mine && <span className="mine-label">Моя запись</span>}
    </button>
  );
}

function DayDetails({ date, day, role, person, clientId, serviceId, message, onBook, onVisit }) {
  const client = role === 'client';
  const any = person === anyMaster;
  const windows = eligibleWindows(day, role, serviceId);
  const visits = client ? day.visits.filter((visit) => ownVisit(visit, clientId)) : day.visits;
  const rows = [
    ...windows.map((window) => ({
      ...window, type: 'window', title: 'Свободно', tone: 'available',
      detail: any ? masters[window.masterId].name : '',
    })),
    ...visits.map((visit) => ({
      ...visit, type: 'visit', visit, title: client ? 'Моя запись' : visit.client.name,
      tone: client ? 'available' : 'busy',
      detail: [services[visit.serviceId].name, !client && visit.manual ? 'По телефону' : '', any ? masters[visit.masterId].name : ''].filter(Boolean).join(' · '),
    })),
    ...(!client ? day.blocked.map((window) => ({ ...window, type: 'blocked', title: 'Другая точка', tone: 'closed' })) : []),
  ].sort((a, b) => a.start - b.start);

  return (
    <section className="panel day-panel" aria-labelledby="day-title">
      <h2 id="day-title">{dateLabel(date)}</h2>
      {!client && day.shift && <p className="day-meta">Утверждённая смена {shiftLabel(day.shift)}</p>}
      <p className="feedback" id="success" role="status">{message}</p>
      {!client && day.shift && <>
        <div className="summary" id="day-summary">
          <span className="summary-label">Загрузка смены</span><Chip tone={loadTone(day.load)}>{day.load}%</Chip>
        </div>
        <p className="free-total">Свободно {minutesLabel(day.free.reduce((sum, window) => sum + duration(window), 0))}</p>
      </>}
      {(!day.shift || (client && !windows.length)) && (
        <p className="no-shift">{day.shift ? 'Нет свободных окон для этой услуги.' : 'На этот день в этой точке нет смены.'}</p>
      )}
      <ul className="intervals" id="intervals" aria-label="Интервалы дня">
        {rows.map((row) => {
          const time = timeRange(row.start, row.end);
          const copy = <><span className="interval-time">{time}</span><span className="interval-copy">
            <span className="interval-label">{row.title}</span>{row.detail && <small>{row.detail}</small>}
          </span></>;
          return (
            <li key={row.id ?? `${row.type}-${row.masterId ?? person}-${time}`}>
              {row.type === 'blocked' && <div className="interval" data-tone={row.tone}>{copy}</div>}
              {row.type === 'window' && (
                <button className="interval" type="button" data-tone={row.tone}
                  aria-label={`${client ? 'Записаться' : 'Записать клиента'}, ${time}${row.detail ? `, ${row.detail}` : ''}`}
                  onClick={() => onBook(row.start, row.masterId ?? person)}>{copy}</button>
              )}
              {row.type === 'visit' && (
                <button className="interval visit-row" type="button" data-tone={row.tone}
                  aria-label={`Открыть запись, ${row.title}, ${time}`} onClick={() => onVisit(row.visit)}>{copy}</button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function Calendar({ model, date, view, role, point, person, clientId, serviceId, message, onSelect, onView, onBook, onVisit }) {
  const byMonth = view === 'month';
  const legend = role === 'client' ? clientLegend : staffLegend;
  const heading = byMonth ? monthLabel(date) : weekLabel(mondayOf(date));

  return (
    <div className="layout" id="calendar-layout">
      <section className="panel calendar" aria-labelledby="period">
        <div className="toolbar">
          <div className="date-nav">
            <button type="button" className="icon-button" aria-label={byMonth ? 'Предыдущий месяц' : 'Предыдущая неделя'} onClick={() => onSelect(movePeriod(date, view, -1))}>‹</button>
            <button type="button" className="icon-button" aria-label={byMonth ? 'Следующий месяц' : 'Следующая неделя'} onClick={() => onSelect(movePeriod(date, view, 1))}>›</button>
            <h2 className="period" id="period" aria-live="polite">{heading}</h2>
          </div>
          <Switch label="Вид календаря" options={[["week", "Неделя"], ["month", "Месяц"]]} value={view} onChange={onView} />
        </div>
        <div className="mode-row">
          <ul className="legend" aria-label="Цвета календаря">
            {legend.map(([tone, label]) => <li key={tone} data-tone={tone}><span className="dot" aria-hidden="true" />{label}</li>)}
          </ul>
        </div>
        <div className="weekdays" aria-hidden="true">{weekdays.map((day) => <span key={day}>{day}</span>)}</div>
        <div className="grid" id="calendar-grid" data-view={view}>
          {periodDays(date, view).map((day) => (
            <DayTile key={day} date={day} selected={date} view={view} day={calendarDay(model, day, point, person)}
              role={role} clientId={clientId} serviceId={serviceId} onSelect={onSelect} />
          ))}
        </div>
      </section>
      <DayDetails date={date} day={calendarDay(model, date, point, person)} role={role} person={person}
        clientId={clientId} serviceId={serviceId} message={message} onBook={onBook} onVisit={onVisit} />
    </div>
  );
}

export function MyVisits({ visits, clientId, message, onVisit }) {
  const upcoming = visits.filter((visit) => ownVisit(visit, clientId) && minutesUntil(visit.date, visit.start) > 0)
    .sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start);

  return (
    <section className="panel requests-panel" aria-labelledby="my-visits-title">
      <h2 id="my-visits-title">Предстоящие визиты</h2>
      <p className="feedback status-message" role="status">{message}</p>
      {upcoming.length === 0 && <p className="day-meta">Предстоящих записей пока нет.</p>}
      <ol className="my-visit-list" id="my-visit-list">
        {upcoming.map((visit) => {
          const time = timeRange(visit.start, visit.end);
          const date = dateLabel(visit.date);
          const service = services[visit.serviceId].name;
          return (
            <li className="my-visit-card" key={visit.id}>
              <div><h3>{service}</h3><p className="my-visit-time">{date} · {time}</p>
                <p className="day-meta">{pointLabel(visit.locationId)} · {masters[visit.masterId].name}</p></div>
              <div className="view-switch"><button type="button" aria-label={`Открыть запись: ${service}, ${date}, ${time}, ${pointLabel(visit.locationId)}`}
                onClick={() => onVisit(visit)}>Открыть запись</button></div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
