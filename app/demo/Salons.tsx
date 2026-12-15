import { useEffect, useMemo, useState } from 'react';
import type { Salon, Service, Slot } from '../../shared/visit.ts';
import { loadSlots } from '../api.ts';
import { Back, Primary } from './Controls.tsx';
import { Icon, SalonMap } from './Map.tsx';
import { clockLabel, dayLabel, priceLabel, samaraToday } from './format.ts';

export type OpenSalon = (salon: Salon, service?: Service) => void;

function Rating({ salon, compact = false }: { salon: Salon; compact?: boolean }) {
  if (salon.rating === null) return null;
  return <span className="rating"><Icon name="star" />{salon.rating.toFixed(1).replace('.', ',')}
    {salon.reviews !== null && (compact ? ` (${salon.reviews})` : ` · ${salon.reviews} оценок`)}</span>;
}

export function Search({ salons, loading, onOpen }: { salons: Salon[]; loading: boolean; onOpen: OpenSalon }) {
  const [query, setQuery] = useState('Женская стрижка');
  const [today, setToday] = useState<boolean | null>(null);
  const [lowPrice, setLowPrice] = useState(false);
  const [ranked, setRanked] = useState(false);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [area, setArea] = useState<number[] | null>(null);
  const [next, setNext] = useState<Record<number, Slot | undefined>>({});

  const offers = useMemo(() => salons.flatMap((salon) => {
    const search = query.trim().toLowerCase();
    const service = salon.services.find((item) => item.name.toLowerCase().includes(search));
    return service ? [{ salon, service, price: service.price }] : [];
  }), [salons, query]);

  useEffect(() => {
    let active = true;
    setNext({});
    Promise.all(offers.map(async ({ service }) => [service.id, (await loadSlots(service.id).catch(() => []))[0]] as const))
      .then((result) => { if (active) setNext(Object.fromEntries(result)); });
    return () => { active = false; };
  }, [offers]);

  const todayOnly = today ?? Object.values(next).some((slot) => slot?.startsAt.slice(0, 10) === samaraToday());
  const mapOffers = useMemo(() => offers.filter(({ salon, service }) =>
    (!lowPrice || service.price <= 2000) && (!ranked || (salon.rating ?? 0) >= 4.5)
    && (!todayOnly || next[service.id]?.startsAt.slice(0, 10) === samaraToday())), [offers, lowPrice, ranked, todayOnly, next]);
  const results = area ? mapOffers.filter(({ salon }) => area.includes(salon.id)) : mapOffers;
  const selected = results.find(({ salon }) => salon.id === selectedId) ?? results[0];
  const nextSlot = selected && next[selected.service.id];
  const serviceNames = [...new Set(salons.flatMap((salon) => salon.services.map(({ name }) => name)))];

  return <main className="search-page">
    <div className="search-query">
      <h1>Найти услугу</h1><p className="subtitle search-subtitle">Салоны и мастера рядом с вами</p>
      <label className="search-field"><Icon name="search" /><input aria-label="Услуга" value={query} list="services"
        onChange={(event) => { setQuery(event.target.value); setArea(null); }} placeholder="Название услуги" /></label>
      <datalist id="services">{serviceNames.map((name) => <option key={name}>{name}</option>)}</datalist>
      <div className="filters">
        <button aria-pressed={todayOnly} onClick={() => setToday(!todayOnly)}>Сегодня</button>
        <button aria-pressed={lowPrice} onClick={() => setLowPrice(!lowPrice)}>До 2 000 ₽</button>
        <button aria-pressed={ranked} onClick={() => setRanked(!ranked)}>Оценка 4,5+</button>
      </div>
    </div>
    <SalonMap pins={mapOffers} selected={selected?.salon.id ?? null} onPick={setSelectedId} onSearch={setArea} />
    <div className="desktop-results">
      <div className="results-heading"><strong>{loading ? 'Загрузка салонов…' : `Салонов в этой области: ${results.length}`}</strong>
        {area && <button className="link-button" onClick={() => setArea(null)}>Показать все</button>}</div>
      {results.map(({ salon, service }) => <button key={salon.id}
        className={`result ${selected?.salon.id === salon.id ? 'selected' : ''}`} onClick={() => onOpen(salon, service)}>
        <span className="spread"><strong className="result-name">{salon.name}</strong><strong className="price">от {priceLabel(service.price)}</strong></span>
        <span className="muted">{salon.address.replace('Самара, ', '')}</span>
        <span className="spread"><Rating salon={salon} compact />{next[service.id] && <strong className="next-time">
          {dayLabel(next[service.id]!.startsAt)}, {clockLabel(next[service.id]!.startsAt)}</strong>}</span>
      </button>)}
      {!loading && !results.length && <p className="muted">Нет подходящих салонов. Измените услугу или фильтры.</p>}
    </div>
    <div className="mobile-result">
      {selected ? <>
        <div className="spread"><strong className="result-name">{selected.salon.name}</strong><strong className="price">от {priceLabel(selected.service.price)}</strong></div>
        <div className="inline"><Rating salon={selected.salon} compact /><span className="muted">{selected.salon.address.replace('Самара, ', '')}</span></div>
        {nextSlot && <span className="time-pill"><Icon name="clock" />{dayLabel(nextSlot.startsAt)} {clockLabel(nextSlot.startsAt)}</span>}
        <Primary onClick={() => onOpen(selected.salon, selected.service)}>Открыть салон</Primary>
      </> : <p className="muted">{loading ? 'Загрузка салонов…' : 'Нет подходящих салонов.'}</p>}
      {area && <button className="link-button" onClick={() => setArea(null)}>Показать все</button>}
    </div>
  </main>;
}

export function SalonPage({ salon, highlighted, onBack, onChoose }: {
  salon: Salon; highlighted: Service; onBack: () => void; onChoose: (service: Service, slot?: Slot) => void;
}) {
  const [slots, setSlots] = useState<Slot[]>([]);
  const pin = useMemo(() => [{ salon, price: highlighted.price }], [salon, highlighted.price]);
  useEffect(() => {
    let active = true;
    setSlots([]);
    loadSlots(highlighted.id).then((values) => { if (active) setSlots(values); }).catch(() => undefined);
    return () => { active = false; };
  }, [highlighted.id]);
  const nearest = slots.filter((slot) => slot.startsAt.slice(0, 10) === slots[0]?.startsAt.slice(0, 10));

  return <main className="salon-page">
    <Back text="К результатам" onClick={onBack} />
    <div className="salon-grid">
      <SalonMap pins={pin} selected={salon.id} detail onPick={() => undefined} />
      <section className="panel salon-card">
        <h1>{salon.name}</h1>
        <div className="inline"><Rating salon={salon} /><span className="muted">Салон красоты</span></div>
        <p className="inline salon-address"><Icon name="pin" />{salon.address}</p>
        <section className="nearest">
          <div className="spread"><h2>Ближайшие окна</h2>{nearest[0] && <span className="next-time">{dayLabel(nearest[0].startsAt)}</span>}</div>
          <p className="muted">Для услуги «{highlighted.name}»</p>
          {nearest.length > 0 ? <div className="time-options">{nearest.filter((slot, i) =>
            i === 0 || nearest[i - 1].startsAt !== slot.startsAt).slice(0, 3).map((slot) => <button key={slot.startsAt}
            onClick={() => onChoose(highlighted, slot)}>{clockLabel(slot.startsAt)}</button>)}</div>
            : <p className="muted">Свободные окна уточняются в расписании.</p>}
        </section>
        <h2 className="services-title">Услуги</h2>
        <section className="service-list">{salon.services.map((service) => <button key={service.id}
          className="service-row" onClick={() => onChoose(service)}>
          <span><strong>{service.name}</strong><span className="muted">{service.duration} мин</span></span>
          <span className="inline price"><strong>{priceLabel(service.price)}</strong><Icon name="right-brand" /></span>
        </button>)}</section>
        <div className="page-action"><Primary onClick={() => onChoose(highlighted)}>Выбрать услугу</Primary></div>
      </section>
    </div>
  </main>;
}
