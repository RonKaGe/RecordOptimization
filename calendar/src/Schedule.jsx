import React, { useState } from 'react';
import { Chip } from './Calendar.jsx';
import {
  addDays, clock, dateLabel, getShift, locations, masters, parseTime, sameShift,
  scheduleConflicts, shiftLabel, shiftPointConflict, signedInMaster, weekLabel,
} from './calendar.js';

const statuses = {
  pending: { tone: 'medium', label: 'На согласовании' },
  approved: { tone: 'low', label: 'Утверждена' },
  returned: { tone: 'busy', label: 'На доработку' },
};

function RequestCard({ request, model, onReview }) {
  const [comment, setComment] = useState('');
  const [saving, setSaving] = useState(false);
  const point = locations[request.locationId];
  const status = statuses[request.status];
  const review = Boolean(onReview) && request.status === 'pending';
  const conflicts = review ? scheduleConflicts(model, request) : [];

  async function reviewRequest(approved) {
    setSaving(true);
    await onReview(request, approved, approved ? '' : comment.trim());
    setSaving(false);
  }

  return (
    <article className="request-card">
      <div className="request-head">
        <h3>{onReview && `${masters[request.masterId].name} · `}{point.name}</h3>
        <Chip tone={status.tone}>{status.label}</Chip>
      </div>
      <p className="day-meta">{point.organization}</p>
      <ul className="request-diff">
        {request.changes.map(({ date, before, after }) => (
          <li key={date}>{dateLabel(date)}: {shiftLabel(before)} → {shiftLabel(after)}</li>
        ))}
      </ul>
      {request.comment && <p className="day-meta">Комментарий администратора: {request.comment}</p>}
      {review && <>
        {conflicts.length > 0 && <ul className="request-conflicts">{conflicts.map((notice, index) => <li key={index}>{notice}</li>)}</ul>}
        <form className="review-form" onSubmit={(event) => event.preventDefault()}>
          <label>Комментарий при возврате<input maxLength={180} value={comment} onChange={(event) => setComment(event.target.value)} /></label>
          <div className="schedule-actions view-switch">
            <button type="button" className="primary" disabled={saving || conflicts.length > 0} onClick={() => reviewRequest(true)}>Утвердить</button>
            <button type="button" disabled={saving} onClick={() => reviewRequest(false)}>Вернуть на доработку</button>
          </div>
        </form>
      </>}
    </article>
  );
}

function requestsForPoint(requests, point, week) {
  return requests.filter((request) => request.masterId === signedInMaster && request.locationId === point && request.week === week);
}

export function ScheduleEditor({ model, point, week, draft, onWeek, onDraft, onSubmit }) {
  const [feedback, setFeedback] = useState({ text: '', error: false });
  const [saving, setSaving] = useState(false);
  const requests = requestsForPoint(model.requests, point, week);
  const pending = requests.some(({ status }) => status === 'pending');
  const locked = pending || saving;
  const days = Array.from({ length: 7 }, (_, index) => {
    const date = addDays(week, index);
    const shift = getShift(model.shifts, date, point, signedInMaster);
    const entered = draft[date] ?? { working: Boolean(shift), start: clock(shift?.start ?? 600), end: clock(shift?.end ?? 1080) };
    const after = entered.working ? { start: parseTime(entered.start), end: parseTime(entered.end) } : null;
    const changed = !sameShift(shift, after);
    const invalid = after && (after.start === null || after.end === null || after.end <= after.start);
    const conflict = after && changed && !invalid ? shiftPointConflict(model, date, point, signedInMaster, after) : '';
    const error = conflict || (invalid ? 'Конец смены должен быть позже начала.' : '');
    return { date, shift, after, changed, error, ...entered };
  });
  const invalidDays = days.some(({ error }) => Boolean(error));

  function changeDay(day, change) {
    const { working, start, end } = day;
    onDraft({ ...draft, [day.date]: { working, start, end, ...change } });
    setFeedback({ text: '', error: false });
  }

  async function submit(event) {
    event.preventDefault();
    if (locked || invalidDays) return;
    const changes = days.filter(({ changed }) => changed).map(({ date, after }) => ({ date, after }));
    if (!changes.length) {
      setFeedback({ text: 'Измени хотя бы одну смену перед отправкой.', error: true });
      return;
    }
    setSaving(true);
    const error = await onSubmit({ masterId: signedInMaster, locationId: point, week, changes });
    setSaving(false);
    setFeedback({ text: error || 'Заявка отправлена. До согласования действует прежний график.', error: Boolean(error) });
  }

  return <>
    <section className="panel schedule-panel" aria-labelledby="schedule-title">
      <div className="toolbar">
        <h2 id="schedule-title">График на неделю</h2>
        <div className="date-nav">
          <button type="button" className="icon-button" aria-label="Предыдущая неделя графика" onClick={() => onWeek(addDays(week, -7))}>‹</button>
          <button type="button" className="icon-button" aria-label="Следующая неделя графика" onClick={() => onWeek(addDays(week, 7))}>›</button>
          <strong className="period" aria-live="polite">{weekLabel(week)}</strong>
        </div>
      </div>
      <p className="day-meta">Укажи рабочие часы в выбранной точке и отправь изменения администратору.</p>
      <p className="feedback status-message" role="status" data-error={feedback.error}>{feedback.text}</p>
      <form className="schedule-form" onSubmit={submit}>
        <div>
          {days.map((day) => (
            <div className="schedule-row" key={day.date}>
              <strong className="schedule-day">{dateLabel(day.date)}</strong>
              <span className="schedule-note approved-hours">Сейчас: {shiftLabel(day.shift)}</span>
              <label className="shift-check"><input type="checkbox" aria-label={`Смена, ${dateLabel(day.date)}`} checked={day.working}
                disabled={locked} aria-describedby={day.error ? `shift-error-${day.date}` : undefined}
                onChange={(event) => changeDay(day, { working: event.target.checked })} />Смена</label>
              {[['start', 'Начало'], ['end', 'Конец']].map(([key, label]) => (
                <label key={key}>{label}<input type="time" required value={day[key]} disabled={locked || !day.working}
                  aria-invalid={Boolean(day.error)} aria-describedby={day.error ? `shift-error-${day.date}` : undefined}
                  aria-label={`${label} смены, ${dateLabel(day.date)}`} onInput={(event) => changeDay(day, { [key]: event.currentTarget.value })} /></label>
              ))}
              <p id={`shift-error-${day.date}`} className="feedback checkout-error shift-error" role="status">{day.error}</p>
            </div>
          ))}
        </div>
        <div className="schedule-actions">
          <button className="primary" type="submit" disabled={locked || invalidDays}>Отправить на согласование</button>
          {pending && <span className="schedule-note">После решения администратора можно будет отправить новые изменения.</span>}
        </div>
      </form>
    </section>
    <section className="panel requests-panel" aria-labelledby="my-requests-title">
      <h2 id="my-requests-title">Мои заявки на эту неделю</h2>
      <div className="request-list">
        {requests.length ? requests.map((request) => <RequestCard key={request.id} request={request} model={model} />)
          : <p className="request-status">Заявок по этой точке и неделе пока нет.</p>}
      </div>
    </section>
  </>;
}

export function AdminApprovals({ model, onReview }) {
  const [feedback, setFeedback] = useState({ text: '', error: false });

  async function review(item, approved, comment) {
    const error = await onReview(item, approved, comment);
    const text = error || (approved ? 'График утверждён. Календарь обновлён.' : 'Заявка возвращена мастеру на доработку.');
    setFeedback({ text, error: Boolean(error) });
  }

  return (
    <div id="admin-panel">
      <section className="panel requests-panel" aria-labelledby="admin-title">
        <h2 id="admin-title">Согласование графика</h2>
        <p className="feedback status-message" role="status" data-error={feedback.error}>{feedback.text}</p>
        <div className="request-list">
          {model.requests.length ? model.requests.map((request) => (
            <RequestCard key={request.id} model={model} request={request} onReview={review} />
          )) : <p className="request-status">Заявок пока нет.</p>}
        </div>
      </section>
    </div>
  );
}
