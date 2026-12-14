import { useEffect, useState } from 'react';
import type { Account } from '../../shared/account.ts';
import { roleLabels, type Role } from '../../shared/roles.ts';
import type { Hold, Salon, Service, Slot, Visit } from '../../shared/visit.ts';
import { addAccountRole, ApiError, confirmVisit, holdSlot, loadAccount, loadSalons, loadSlots, logout, myVisits, releaseHold } from '../api.ts';
import { Back, Details, Primary, Progress, type VisitDetails } from './Controls.tsx';
import { clockLabel, dayLabel, priceLabel } from './format.ts';
import { Icon } from './Map.tsx';
import { SalonPage, Search } from './Salons.tsx';
import { SignIn } from './SignIn.tsx';

type Page = 'search' | 'salon' | 'time' | 'auth' | 'done' | 'visits' | 'profile';
type Choice = { salon: Salon; service: Service; slot?: Slot };
type Pending = Hold & { choice: Choice };
const pendingKey = 'ryadom-samara-hold';

function savedHold(): Pending | null {
  try {
    const saved = JSON.parse(sessionStorage.getItem(pendingKey) ?? 'null') as Pending | null;
    return saved?.token && saved.choice?.slot ? saved : null;
  } catch { return null; }
}

function visitPreview({ salon, service, slot }: Choice): VisitDetails {
  return { salon: salon.name, address: salon.address, service: service.name, price: service.price,
    duration: service.duration, startsAt: slot?.startsAt ?? '', masterName: slot?.masterName ?? '' };
}

function BookingTime({ choice, version, busy, onSelect, onChangeService, onNext }: {
  choice: Choice; version: number; busy: boolean; onSelect: (slot?: Slot) => void; onChangeService: () => void; onNext: () => void;
}) {
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [day, setDay] = useState(choice.slot?.startsAt.slice(0, 10) ?? '');
  const [master, setMaster] = useState(choice.slot?.masterId);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    setSlots(null);
    setError('');
    loadSlots(choice.service.id).then((values) => { if (active) setSlots(values); })
      .catch((problem: Error) => { if (active) setError(problem.message); });
    return () => { active = false; };
  }, [choice.service.id, version]);

  const masters = new Map((slots ?? []).map((slot) => [slot.masterId, slot.masterName]));
  const masterId = master && masters.has(master) ? master : masters.keys().next().value;
  const times = (slots ?? []).filter((slot) => slot.masterId === masterId);
  const days = [...new Set(times.map((slot) => slot.startsAt.slice(0, 10)))];
  const activeDay = days.includes(day) ? day : days[0];
  const selected = choice.slot;
  const selectionAvailable = times.some((slot) => slot.startsAt === selected?.startsAt && slot.scheduleId === selected.scheduleId);

  return <section className="time-stage">
    <h1>Выберите время</h1><p className="subtitle">Запись в салон «{choice.salon.name}»</p>
    <div className="panel selected-service">
      <p className="muted">Услуга</p><div className="spread"><div><h2>{choice.service.name}</h2>
        <p className="muted">{choice.service.duration} мин</p></div><strong className="price">{priceLabel(choice.service.price)}</strong></div>
      <Back text="Сменить услугу" onClick={onChangeService} />
    </div>
    <div className="panel schedule">
      {masters.size > 1 && <label className="field">Мастер<select value={masterId} onChange={(event) => {
        setMaster(Number(event.target.value)); setDay(''); onSelect(undefined);
      }}>{[...masters].map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>}
      <div className="spread"><h2>{activeDay ? dayLabel(activeDay) : 'Свободное время'}</h2><span className="muted">По времени Самары</span></div>
      {days.length > 1 && <div className="filters">{days.map((date) => <button key={date} aria-pressed={date === activeDay}
        onClick={() => { setDay(date); onSelect(undefined); }}>{dayLabel(date)}</button>)}</div>}
      <div className="time-options">{times.filter((slot) => slot.startsAt.startsWith(activeDay)).map((slot) => <button
        key={`${slot.scheduleId}-${slot.startsAt}`} aria-pressed={selected?.startsAt === slot.startsAt && selected.scheduleId === slot.scheduleId}
        onClick={() => onSelect(slot)}>{clockLabel(slot.startsAt)}</button>)}</div>
      {slots === null && !error && <p className="muted">Загрузка свободных окон…</p>}
      {slots?.length === 0 && <p className="muted">Свободных окон пока нет.</p>}
      {error && <p className="error" role="alert">{error}</p>}
    </div>
    <div className="page-action"><Primary disabled={busy || !selectionAvailable} onClick={onNext}>Продолжить</Primary></div>
  </section>;
}

export default function Demo() {
  const [qr] = useState(() => Number(new URLSearchParams(location.search).get('point')) || null);
  const [pending, setPending] = useState(savedHold);
  const [page, setPage] = useState<Page>(() => pending ? 'auth' : qr ? 'salon' : 'search');
  const [choice, setChoice] = useState<Choice | null>(() => pending?.choice ?? null);
  const [salons, setSalons] = useState<Salon[]>([]);
  const [loading, setLoading] = useState(true);
  const [account, setAccount] = useState<Account | null>(null);
  const [checking, setChecking] = useState(true);
  const [visit, setVisit] = useState<Visit | null>(null);
  const [visits, setVisits] = useState<Visit[]>([]);
  const [destination, setDestination] = useState<'profile' | 'visits'>('profile');
  const [version, setVersion] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  function report(problem: unknown) {
    setError(problem instanceof Error ? problem.message : 'Попробуйте ещё раз.');
  }

  useEffect(() => {
    document.documentElement.lang = 'ru';
    document.title = 'Рядом — запись в Самаре';
    loadAccount().then(setAccount).catch(report).finally(() => setChecking(false));
    loadSalons().then((items) => {
      setSalons(items);
      if (qr && !pending) {
        const salon = items.find((item) => item.id === qr);
        if (salon) setChoice({ salon, service: salon.services[0] });
        else { setPage('search'); setError('Точка по ссылке недоступна. Выберите салон на карте.'); }
      }
    }).catch(report).finally(() => setLoading(false));
  }, []);

  const accountId = account?.id;
  useEffect(() => {
    if (page !== 'visits' || !accountId) return;
    let active = true;
    myVisits().then((items) => { if (active) setVisits(items); }).catch(report);
    return () => { active = false; };
  }, [page, accountId]);

  useEffect(() => { window.scrollTo(0, 0); }, [page]);

  function go(target: Page) { setError(''); setPage(target); }

  function remember(hold: Pending | null) {
    setPending(hold);
    try { if (hold) sessionStorage.setItem(pendingKey, JSON.stringify(hold)); else sessionStorage.removeItem(pendingKey); }
    catch { /* Состояние остаётся в памяти, пока открыта страница. */ }
  }

  async function finish(hold: Pending) {
    const saved = await confirmVisit(hold.token);
    remember(null);
    setVisit(saved);
    setAccount((previous) => previous && !previous.roles.includes('client')
      ? { ...previous, roles: [...previous.roles, 'client'] } : previous);
    go('done');
  }

  async function run(work: () => Promise<void>) {
    setBusy(true);
    setError('');
    try { await work(); }
    catch (problem) {
      if (problem instanceof ApiError && problem.code === 'slot_unavailable') {
        remember(null);
        setChoice((previous) => previous ? { ...previous, slot: undefined } : previous);
        setVersion((previous) => previous + 1);
        setPage('time');
      } else if (problem instanceof ApiError && problem.status === 401) {
        setAccount(null);
        setPage('auth');
      }
      report(problem);
    } finally { setBusy(false); }
  }

  function book() {
    if (!choice?.slot) return;
    const { slot } = choice;
    void run(async () => {
      const hold = { ...await holdSlot(choice.service.id, slot, qr === choice.salon.id), choice };
      remember(hold);
      if (account) await finish(hold);
      else go('auth');
    });
  }

  function returnToTime() {
    void run(async () => {
      if (pending) await releaseHold(pending.token);
      remember(null);
      go('time');
    });
  }

  function accountPage(target: 'profile' | 'visits') {
    setDestination(target);
    setVisits([]);
    go(account ? target : 'auth');
  }

  const booking = page === 'time' || (page === 'auth' && pending) || page === 'done';
  const showTabs = page === 'search' || page === 'profile' || page === 'visits';
  const summary = page === 'done' && visit ? visit : choice && booking ? visitPreview(choice) : null;

  return <>
    <link rel="stylesheet" href="/design/demo.css" precedence="default" />
    <link rel="stylesheet" href="/demo-lib/leaflet/leaflet.css" precedence="default" />
    <link rel="stylesheet" href="/demo-lib/manrope/index.css" precedence="default" />
    <link rel="stylesheet" href="/demo-lib/golos/index.css" precedence="default" />
    <div className={`demo ${showTabs ? 'with-tabs' : 'inner-screen'}`}>
      <header className="site-header"><div className="head-inner">
        <button className="brand" onClick={() => go('search')}><Icon name="mark" />Рядом</button>
        <nav aria-label="Разделы" className="desktop-nav">
          <button className={booking || page === 'search' ? 'active' : ''}
            onClick={() => booking && choice ? go('time') : go('search')}>{booking ? 'Запись в салон' : 'Найти услугу'}</button>
          {!booking && <button className={page === 'visits' ? 'active' : ''} disabled={checking || busy}
            onClick={() => accountPage('visits')}>Мои записи</button>}
        </nav>
        {!booking && <div className="header-end"><div className="city"><Icon name="pin" />Самара<Icon name="down" /></div>
          <button className="login" disabled={checking || busy} onClick={() => accountPage('profile')}>{account ? 'Профиль' : 'Войти'}</button></div>}
      </div></header>

      {pending && page !== 'auth' && <div className="saved-hold"><button className="link-button" onClick={() => {
        setChoice(pending.choice); go('auth');
      }}>Вернуться к записи · {clockLabel(pending.choice.slot?.startsAt ?? '')}</button></div>}
      {error && <p className="global-error error" role="alert">{error}</p>}
      {page === 'search' && <Search salons={salons} loading={loading} onOpen={(salon, service) => {
        setChoice({ salon, service: service ?? salon.services[0] }); go('salon');
      }} />}
      {page === 'salon' && (choice ? <SalonPage key={choice.salon.id} salon={choice.salon} highlighted={choice.service}
        onBack={() => go('search')} onChoose={(service, slot) => {
          setChoice({ ...choice, service, slot }); go('time');
        }} /> : <p className="global-error muted">Загрузка салона…</p>)}

      {(page === 'time' || page === 'auth' || page === 'done') && <main className="booking-page">
        <Back text={page === 'time' ? 'К салону' : page === 'auth' && pending ? 'К выбору времени' : 'К поиску'}
          onClick={() => { if (busy) return; if (page === 'time') go('salon'); else if (page === 'auth' && pending) returnToTime(); else go('search'); }} />
        <div className="booking-grid">
          <div className="stage">
            {booking && page !== 'done' && <Progress step={page === 'time' ? 0 : 1} />}
            {page === 'time' && choice && <BookingTime key={choice.service.id} choice={choice} version={version} busy={busy}
              onChangeService={() => go('salon')} onSelect={(slot) => setChoice({ ...choice, slot })}
              onNext={() => { if (pending) { setChoice(pending.choice); go('auth'); } else book(); }} />}
            {page === 'auth' && <>
              {pending && <p className="muted hold-notice">Временная бронь до {new Date(pending.expiresAt).toLocaleTimeString('ru-RU', {
                timeZone: 'Europe/Samara', hour: '2-digit', minute: '2-digit',
              })}</p>}
              {pending && account ? <><h1>Подтвердите запись</h1><div className="page-action">
                <Primary disabled={busy} onClick={() => run(() => finish(pending))}>Подтвердить запись</Primary></div></>
                : <SignIn forVisit={Boolean(pending)} onSignIn={async (profile) => {
                  setAccount(profile);
                  if (pending) await run(() => finish(pending));
                  else go(destination);
                }} />}
            </>}
            {page === 'done' && visit && <div className="success">
              <span className="confirmation-icon"><Icon name="confirmed" /></span>
              <h1>Вы записаны</h1><p className="subtitle">Запись в салон «{visit.salon}» подтверждена.</p>
              <div className="page-action"><Primary onClick={() => go('search')}>Вернуться к поиску</Primary></div>
            </div>}
          </div>
          {summary && <Details visit={summary} />}
        </div>
      </main>}

      {(page === 'visits' || page === 'profile') && account && <main className="account-page">
        <h1>{page === 'visits' ? 'Мои записи' : 'Профиль'}</h1>
        {page === 'visits' ? (visits.length ? visits.map((item) => <Details key={item.id} visit={item} />)
          : <p className="muted">Записей пока нет.</p>) : <div className="panel profile-card">
          <h2>{[account.firstName, account.lastName].filter(Boolean).join(' ') || 'Ваш аккаунт'}</h2>
          <p>{account.email} · {account.phone}</p><p>{account.roles.map((role) => roleLabels[role]).join(', ')}</p>
          <div className="filters">{(Object.keys(roleLabels) as Role[]).filter((role) => !account.roles.includes(role))
            .map((role) => <button key={role} disabled={busy} onClick={() => run(async () => setAccount(await addAccountRole(role)))}>
              Добавить роль «{roleLabels[role]}»</button>)}</div>
          <button className="link-button" disabled={busy} onClick={() => run(async () => {
            await logout(); setAccount(null); setVisits([]); go('search');
          })}>Выйти</button>
        </div>}
      </main>}

      {showTabs && <nav aria-label="Разделы" className="mobile-tabs">
        <button className={page === 'search' ? 'active' : ''} onClick={() => go('search')}><Icon name="tab-pin" />Карта</button>
        <button className={page === 'visits' ? 'active' : ''} disabled={checking || busy}
          onClick={() => accountPage('visits')}><Icon name="calendar" />Записи</button>
        <button className={page === 'profile' ? 'active' : ''} disabled={checking || busy}
          onClick={() => accountPage('profile')}><Icon name="profile" />Профиль</button>
      </nav>}
    </div>
  </>;
}
