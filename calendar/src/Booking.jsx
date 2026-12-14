import React, { useEffect, useRef, useState } from 'react';
import {
  bookingConflict, bookingWindows, canChangeVisit, clock, dateLabel, demoNow, demoSmsCode, isFree,
  locations, masters, minutesUntil, nearestStart, normalizePhone, parseTime, pointLabel,
  serviceLabel, services, timeRange,
} from './calendar.js';

function Modal({ title, extraClass = '', onClose, beforeHeading, children }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => { if (dialog.open) dialog.close(); };
  }, []);

  return (
    <dialog ref={ref} className={extraClass} aria-labelledby="dialog-title" onCancel={(event) => { event.preventDefault(); onClose(); }}>
      {beforeHeading}
      <div className="dialog-title">
        <h2 id="dialog-title">{title}</h2>
        <button type="button" className="icon-button" aria-label="Закрыть" onClick={onClose}>×</button>
      </div>
      {children}
    </dialog>
  );
}

function VisitFacts({ visit, includeMaster = true, includeClient = false, includeDuration = false, className = 'visit-detail-list' }) {
  const service = services[visit.serviceId];
  const details = [
    ['Точка', pointLabel(visit.locationId)],
    ['Услуга', service.name],
    ...(includeMaster ? [['Мастер', masters[visit.masterId].name]] : []),
    ['Дата', dateLabel(visit.date)],
    ['Время', `${timeRange(visit.start, visit.end)}${includeDuration ? ` · ${service.minutes} мин` : ''}`],
    ...(includeClient ? [['Клиент', visit.client.name], ...(visit.client.phone ? [['Телефон', visit.client.phone]] : [])] : []),
  ];
  return <dl className={className}>{details.map(([label, value]) => (
    <React.Fragment key={label}><dt>{label}</dt><dd>{value}</dd></React.Fragment>
  ))}</dl>;
}

export function VisitModal({ visit, exists, role, point, person, clientId, onClose, onMove, onCancel }) {
  const client = role === 'client';
  const remaining = minutesUntil(visit.date, visit.start);
  const modifiable = exists && canChangeVisit(visit, role, point, person, clientId);
  const urgent = client && remaining > 0 && remaining < 1440;
  const [confirm, setConfirm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function cancel() {
    setSaving(true);
    setError(await onCancel(visit));
    setSaving(false);
  }

  return (
    <Modal title={client ? 'Моя запись' : 'Запись клиента'} onClose={onClose}>
      <VisitFacts visit={visit} includeMaster={client} includeClient={!client} />
      {!exists && <p className="feedback checkout-error" role="status">Запись уже отменена.</p>}
      {remaining <= 0 && <p className="day-meta">Время начала визита уже наступило.</p>}
      {urgent && <>
        <p className="day-meta">До визита меньше 24 часов. Для переноса или отмены позвони мастеру.</p>
        <a className="primary phone-action" href={`tel:${masters[visit.masterId].phone}`}>Позвонить мастеру</a>
      </>}
      {modifiable && (confirm ? <>
        <p className="day-meta">Отменить визит? Время снова станет доступно для записи.</p>
        <div className="visit-actions">
          <button type="button" className="primary" disabled={saving} onClick={cancel}>Подтвердить отмену</button>
          <button type="button" className="plain-action" disabled={saving} onClick={() => setConfirm(false)}>Оставить запись</button>
        </div>
        <p className="feedback checkout-error" role="status">{error}</p>
      </> : (
        <div className="visit-actions">
          <button type="button" className="primary" onClick={() => onMove(visit)}>Перенести запись</button>
          <button type="button" className="plain-action cancel-action" onClick={() => setConfirm(true)}>Отменить запись</button>
        </div>
      ))}
    </Modal>
  );
}

function BookingSteps({ stage }) {
  return (
    <ol className="booking-steps" aria-label="Этапы записи">
      <li className={stage === 'time' ? undefined : 'finished-step'} aria-current={stage === 'time' ? 'step' : undefined}>Время</li>
      <li aria-current={stage === 'phone' ? 'step' : undefined}>Телефон</li><li>Готово</li>
    </ol>
  );
}

export function BookingModal({ model, draft, role, onClose, onSave, onCheckout }) {
  const old = draft.movingVisit;
  const manual = role !== 'client' && !old;
  const clientNew = role === 'client' && !old;
  const [date, setDate] = useState(draft.date);
  const [startText, setStartText] = useState(clock(draft.start));
  const [serviceId, setService] = useState(draft.serviceId);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const modelAtOpen = useRef(model);
  const start = parseTime(startText);
  const minutes = services[serviceId].minutes;
  const windows = bookingWindows(model, date, draft.locationId, draft.masterId, old);
  const valid = isFree(windows, start, minutes);
  const same = old && old.date === date && old.start === start;
  const candidate = valid ? null : nearestStart(windows, start ?? windows[0]?.start ?? 0, minutes);
  const suggestion = candidate !== null && !(old && old.date === date && old.start === candidate);
  const selectionWasFree = !valid && isFree(bookingWindows(modelAtOpen.current, date, draft.locationId, draft.masterId, old), start, minutes);
  const lostSelection = selectionWasFree || (draft.fromCheckout && serviceId === draft.serviceId && start === draft.start && !valid);

  async function submit(event) {
    event.preventDefault();
    if (!valid || same || saving) return;
    const appointment = { date, start, end: start + minutes, serviceId, locationId: draft.locationId, masterId: draft.masterId };
    if (clientNew) {
      onCheckout(appointment);
      return;
    }
    const normalized = normalizePhone(phone);
    if (manual && (!name.trim() || !normalized)) {
      setError(!name.trim() ? 'Введи имя клиента.' : 'Введи 10 цифр номера или номер с +7.');
      return;
    }
    setSaving(true);
    setError(await onSave(appointment, old, manual ? { name: name.trim(), phone: normalized } : null));
    setSaving(false);
  }

  const dateHint = old ? `Текущий визит: ${dateLabel(old.date)}, ${timeRange(old.start, old.end)}` : dateLabel(draft.date);
  const intervalHint = start !== null && start + minutes < 1440 ? `Время визита: ${timeRange(start, start + minutes)}` : 'Укажи время с точностью до минуты.';
  let availabilityError = '';
  if (same) availabilityError = 'Для переноса выбери другую дату или время.';
  else if (!date || (old && date < demoNow.date)) availabilityError = 'Укажи будущую дату визита.';
  else if (lostSelection) availabilityError = bookingConflict;
  else if (candidate === null && !valid) availabilityError = 'На этот день нет окна такой длительности.';
  else if (start !== null && !valid) availabilityError = 'Услуга не помещается в это время.';

  return (
    <Modal title={old ? 'Перенос записи' : manual ? 'Ручная запись' : 'Услуга и время'} onClose={onClose}
      beforeHeading={clientNew && <BookingSteps stage="time" />}>
      <p className="day-meta">{dateHint}</p>
      <p className="day-meta">{masters[draft.masterId].name} · {pointLabel(draft.locationId)}</p>
      <form onSubmit={submit}>
        <label>Услуга<select value={serviceId} disabled={Boolean(old) || saving} onChange={(event) => { setService(event.target.value); setError(''); }}>
          {Object.entries(services).map(([id, service]) => <option key={id} value={id}>{serviceLabel(service)}</option>)}
        </select></label>
        {old && <label>Новая дата<input type="date" min={demoNow.date} value={date} required disabled={saving} onInput={(event) => { setDate(event.currentTarget.value); setError(''); }} /></label>}
        <label>Начало<input type="time" step="60" value={startText} aria-describedby="booking-hint" required disabled={saving}
          onInput={(event) => { setStartText(event.currentTarget.value); setError(''); }} /></label>
        <p id="booking-hint" className="booking-hint">{intervalHint}</p>
        {suggestion && <button className="suggestion" type="button" disabled={saving} onClick={() => { setStartText(clock(candidate)); setError(''); }}>Выбрать {clock(candidate)}</button>}
        {manual && <>
          <label>Имя клиента<input maxLength={80} required placeholder="Например, Мария" value={name} onChange={(event) => { setName(event.target.value); setError(''); }} /></label>
          <label>Тестовый телефон<input type="tel" maxLength={24} required placeholder="+7 000 000-00-03" value={phone} onChange={(event) => { setPhone(event.target.value); setError(''); }} /></label>
        </>}
        <p className="feedback checkout-error" role="status">{error || availabilityError}</p>
        <button className="primary" type="submit" disabled={!valid || same || saving}>{old ? 'Сохранить перенос' : manual ? 'Записать клиента' : 'Продолжить'}</button>
      </form>
    </Modal>
  );
}

export function CheckoutModal({ model, appointment, onClose, onBack, onConfirm, onDone }) {
  const [stage, setStage] = useState('phone');
  const [phoneInput, setPhoneInput] = useState('');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const phoneRef = useRef(null);
  const codeRef = useRef(null);
  useEffect(() => {
    if (stage === 'phone') phoneRef.current?.focus();
    if (stage === 'code') codeRef.current?.focus();
  }, [stage]);
  const done = stage === 'done';
  const { date, locationId, masterId, start, end } = appointment;
  const available = isFree(bookingWindows(model, date, locationId, masterId), start, end - start);
  const unavailable = !done && !saving && !available;

  function obtainCode(event) {
    event.preventDefault();
    if (!available) return;
    const normalized = normalizePhone(phoneInput);
    if (!normalized) {
      setError('Введи 10 цифр номера или номер с +7.');
      return;
    }
    setError('');
    setCode('');
    setPhone(normalized);
    setStage('code');
  }

  async function confirm(event) {
    event.preventDefault();
    if (!available || saving) return;
    if (code !== demoSmsCode) {
      setError('Код не подошёл. Проверь цифры и попробуй ещё раз.');
      return;
    }
    setSaving(true);
    const reason = await onConfirm(appointment, { phone });
    setSaving(false);
    if (reason) { setError(reason); return; }
    setStage('done');
  }

  const title = done ? 'Вы записаны' : stage === 'phone' ? 'Ваш номер телефона' : 'Код из СМС';
  const pointName = locations[appointment.locationId].name;
  const before = done ? <span className="confirmed-mark" aria-hidden="true">✓</span> : <BookingSteps stage="phone" />;

  return (
    <Modal title={title} extraClass="checkout" onClose={onClose} beforeHeading={before}>
      <p className="day-meta">{done ? `Запись в точку «${pointName}» подтверждена.`
        : stage === 'phone' ? 'Для проверки подойдёт тестовый номер +7 000 000-00-03.' : `Тестовое подтверждение для номера ${phone}.`}</p>
      {stage === 'phone' && <div className="checkout-card">
        <form id="checkout-phone-form" onSubmit={obtainCode}>
          <label>Мобильный телефон<input ref={phoneRef} type="tel" autoComplete="tel" maxLength={24} required placeholder="+7 000 000-00-03"
            value={phoneInput} onChange={(event) => { setPhoneInput(event.target.value); setError(''); }} /></label>
        </form>
      </div>}
      {stage === 'code' && <div className="checkout-card">
        <form id="checkout-code-form" onSubmit={confirm}>
          <label htmlFor="checkout-code">Код из шести цифр</label>
          <div className="otp-field">
            <input id="checkout-code" ref={codeRef} type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={6}
              value={code} required aria-describedby="checkout-code-hint" onChange={(event) => { setCode(event.target.value.replace(/\D/g, '')); setError(''); }} />
            <div className="otp-digits" aria-hidden="true">{Array.from({ length: 6 }, (_, index) => <span key={index}>{code[index]}</span>)}</div>
          </div>
          <p className="day-meta" id="checkout-code-hint">В демо введи код {demoSmsCode}.</p>
          <button className="checkout-link" type="button" disabled={saving} onClick={() => { setStage('phone'); setError(''); }}>Изменить номер</button>
        </form>
      </div>}
      <section className="checkout-card" aria-labelledby="checkout-details-title">
        <h3 id="checkout-details-title">Детали визита</h3>
        <VisitFacts visit={appointment} includeDuration className="checkout-facts" />
      </section>
      {!done && <p className="feedback checkout-error" role="status">{unavailable ? bookingConflict : error}</p>}
      {!done && <div className="checkout-actions">
        <button type="submit" form={stage === 'phone' ? 'checkout-phone-form' : 'checkout-code-form'} className="primary"
          disabled={!available || saving}>{stage === 'phone' ? 'Получить код' : 'Подтвердить запись'}</button>
        <button type="button" className="checkout-link" disabled={saving} onClick={onBack}>К выбору услуги и времени</button>
      </div>}
      {done && <div className="checkout-actions">
        <button type="button" className="primary" onClick={onDone}>Мои записи</button>
        <button type="button" className="checkout-link" onClick={onClose}>Вернуться к календарю</button>
      </div>}
    </Modal>
  );
}
