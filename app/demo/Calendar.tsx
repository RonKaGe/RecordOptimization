import { useEffect, useState } from 'react';
import type { CalendarAvailability, Service, Slot } from '../../shared/visit.ts';
import { loadCalendar } from '../api.ts';
import { Primary } from './Controls.tsx';
import { clockLabel } from './format.ts';

type View = 'week' | 'month';
type DayStatus = 'available' | 'busy' | 'closed';

const weekdays = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
const labels = { available: 'Есть окна', busy: 'Нет окон', closed: 'Нет смены' };
const views = [['week', 'Неделя'], ['month', 'Месяц']] as const;
const dateFormat = new Intl.DateTimeFormat('ru-RU', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
const monthFormat = new Intl.DateTimeFormat('ru-RU', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const weekFormat = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const asDate = (date: string) => new Date(`${date}T00:00:00Z`);
const iso = (date: Date) => date.toISOString().slice(0, 10);
const capitalize = (value: string) => value[0].toUpperCase() + value.slice(1);

function addDays(date: string, count: number) {
  const shifted = asDate(date);
  shifted.setUTCDate(shifted.getUTCDate() + count);
  return iso(shifted);
}

function mondayOf(date: string) {
  return addDays(date, -((asDate(date).getUTCDay() + 6) % 7));
}

function monthStart(date: string, offset = 0) {
  const value = asDate(date);
  return iso(new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth() + offset, 1)));
}

function timeRange(slot: Slot, duration: number) {
  const end = new Date(Date.parse(`${slot.startsAt}Z`) + duration * 60_000).toISOString();
  return `${clockLabel(slot.startsAt)}–${clockLabel(end)}`;
}

function sameSlot(slot: Slot, selected?: Slot) {
  return slot.startsAt === selected?.startsAt && slot.scheduleId === selected.scheduleId;
}

function Calendar({ date, firstDay, lastDay, statusFor, onSelect }: {
  date: string; firstDay: string; lastDay: string; statusFor: (date: string) => DayStatus; onSelect: (date: string) => void;
}) {
  const [view, setView] = useState<View>('week');
  const byMonth = view === 'month';
  const month = monthStart(date);
  const monthEnd = addDays(monthStart(date, 1), -1);
  const firstTile = mondayOf(byMonth ? month : date);
  const lastTile = addDays(mondayOf(byMonth ? monthEnd : date), 6);
  const heading = byMonth ? capitalize(monthFormat.format(asDate(date))) : weekFormat.formatRange(asDate(firstTile), asDate(lastTile));
  const previous = byMonth ? monthStart(date, -1) : addDays(firstTile, -7);
  const next = byMonth ? monthStart(date, 1) : addDays(firstTile, 7);
  const canGoBack = (byMonth ? month : firstTile) > firstDay;

  const tiles = [];
  for (let day = firstTile; day <= lastTile; day = addDays(day, 1)) {
    const disabled = day < firstDay || day > lastDay || (byMonth && (day < month || day > monthEnd));
    const status = disabled ? undefined : statusFor(day);
    tiles.push(<button key={day} type="button" className="calendar-day" data-date={day} data-tone={status}
      disabled={disabled} aria-pressed={day === date}
      aria-label={`${capitalize(dateFormat.format(asDate(day)))}. ${status ? labels[status] : 'Дата недоступна'}`}
      onClick={() => onSelect(day)}>
      <strong>{asDate(day).getUTCDate()}</strong>
      {status && <span className="calendar-chip"><span className="calendar-dot" aria-hidden="true" />
        <span className="calendar-cell-label">{labels[status]}</span></span>}
    </button>);
  }

  return <section className="booking-calendar" aria-labelledby="calendar-period">
    <div className="calendar-toolbar">
      <div className="calendar-nav">
        <button type="button" aria-label={byMonth ? 'Предыдущий месяц' : 'Предыдущая неделя'}
          disabled={!canGoBack} onClick={() => onSelect(previous < firstDay ? firstDay : previous)}>‹</button>
        <button type="button" aria-label={byMonth ? 'Следующий месяц' : 'Следующая неделя'}
          disabled={next > lastDay} onClick={() => onSelect(next)}>›</button>
        <h2 id="calendar-period" aria-live="polite">{heading}</h2>
      </div>
      <div className="calendar-switch" role="group" aria-label="Вид календаря">
        {views.map(([id, name]) => <button key={id} type="button" aria-pressed={view === id}
          onClick={() => setView(id)}>{name}</button>)}
      </div>
    </div>
    <ul className="calendar-legend" aria-label="Обозначения календаря">
      {Object.entries(labels).map(([status, label]) => <li key={status} data-tone={status}>
        <span className="calendar-dot" aria-hidden="true" />{label}
      </li>)}
    </ul>
    <div className="calendar-grid calendar-weekdays" aria-hidden="true">{weekdays.map((day) => <span key={day}>{day}</span>)}</div>
    <div className="calendar-grid" role="group" aria-label={byMonth ? 'Дни месяца' : 'Дни недели'}>{tiles}</div>
  </section>;
}

export function BookingCalendar({ service, selected, version, busy, onSelect, onNext }: {
  service: Service; selected?: Slot; version: number; busy: boolean; onSelect: (slot?: Slot) => void; onNext: () => void;
}) {
  const [availability, setAvailability] = useState<CalendarAvailability | null>(null);
  const [day, setDay] = useState(selected?.startsAt.slice(0, 10));
  const [master, setMaster] = useState(selected?.masterId);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setAvailability(null);
    setError('');
    loadCalendar(service.id).then((values) => { if (active) setAvailability(values); })
      .catch((problem: Error) => { if (active) setError(problem.message); });
    return () => { active = false; };
  }, [service.id, version]);

  if (!availability) return <div className="panel schedule">{error
    ? <p className="error" role="alert">{error}</p> : <p className="muted" role="status">Загрузка календаря…</p>}</div>;

  const { firstDay, lastDay, shifts, slots } = availability;
  const masters = new Map(shifts.map(({ masterId, masterName }) => [masterId, masterName]));
  const masterId = master && masters.has(master) ? master : undefined;
  const shiftDays = new Set(shifts.filter((shift) => !masterId || shift.masterId === masterId).map((shift) => shift.date));
  const freeDays = new Set<string>();
  const times = slots.filter((slot) => !masterId || slot.masterId === masterId);
  times.forEach((slot) => freeDays.add(slot.startsAt.slice(0, 10)));
  const activeDay = day && day >= firstDay && day <= lastDay ? day : freeDays.values().next().value ?? firstDay;
  const daySlots = times.filter((slot) => slot.startsAt.startsWith(activeDay));
  const statusFor = (date: string): DayStatus => freeDays.has(date) ? 'available' : shiftDays.has(date) ? 'busy' : 'closed';

  return <>
    <div className="panel schedule">
      {masters.size > 1 && <label className="field">Мастер<select value={masterId ?? ''} onChange={(event) => {
        setMaster(Number(event.target.value) || undefined); setDay(activeDay); onSelect(undefined);
      }}>
        <option value="">Любой мастер</option>
        {[...masters].map(([id, name]) => <option key={id} value={id}>{name}</option>)}
      </select></label>}
      <Calendar date={activeDay} firstDay={firstDay} lastDay={lastDay} statusFor={statusFor}
        onSelect={(date) => { if (date !== activeDay) { setDay(date); onSelect(undefined); } }} />
      <section className="calendar-details" aria-labelledby="calendar-date">
        <div className="spread"><h2 id="calendar-date" aria-live="polite">{capitalize(dateFormat.format(asDate(activeDay)))}</h2>
          <span className="muted">По времени Самары</span></div>
        {daySlots.length ? <ul className="calendar-windows" aria-label="Свободные окна">
          {daySlots.map((slot) => <li key={`${slot.scheduleId}-${slot.startsAt}`}>
            <button type="button" aria-pressed={sameSlot(slot, selected)} onClick={() => onSelect(slot)}>
              <strong>{timeRange(slot, service.duration)}</strong><span>{slot.masterName}</span>
            </button>
          </li>)}
        </ul> : <p className="muted" role="status">{shiftDays.has(activeDay)
          ? 'Нет свободных окон для этой услуги.' : masterId ? 'У выбранного мастера в этой точке нет смены.'
            : 'На этот день в этой точке нет смены для выбранной услуги.'}</p>}
      </section>
    </div>
    <div className="page-action"><Primary disabled={busy || !daySlots.some((slot) => sameSlot(slot, selected))}
      onClick={onNext}>Продолжить</Primary></div>
  </>;
}
