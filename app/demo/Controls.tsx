import type { ButtonHTMLAttributes } from 'react';
import type { Visit } from '../../shared/visit.ts';
import { Icon } from './Map.tsx';
import { clockLabel, dayLabel, priceLabel } from './format.ts';

export function Primary({ children, ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" className="primary" {...props}>{children}<Icon name="right" /></button>;
}

export function Back({ text, onClick }: { text: string; onClick: () => void }) {
  return <button type="button" className="back" onClick={onClick}><Icon name="back" />{text}</button>;
}

export type VisitDetails = Omit<Visit, 'id'>;

export function Details({ visit }: { visit: VisitDetails }) {
  return <aside className="panel details">
    <h2>Детали визита</h2>
    <div className="details-address"><Icon name="pin" /><div><strong>{visit.salon}</strong><p>{visit.address}</p></div></div>
    <div className="detail-service"><strong>{visit.service}</strong>
      <p>{visit.startsAt && <span>{dayLabel(visit.startsAt)}, {clockLabel(visit.startsAt)} · </span>}{visit.duration} мин</p>
      {visit.masterName && <p>{visit.masterName}</p>}
    </div>
    <div className="spread"><span className="muted">К оплате в салоне</span><strong className="price">{priceLabel(visit.price)}</strong></div>
  </aside>;
}

export function Progress({ step }: { step: number }) {
  return <ol className="progress" aria-label="Этапы записи">{['Время', 'Вход', 'Готово'].map((label, index) =>
    <li key={label} className={index === step ? 'current' : index < step ? 'complete' : ''}
      aria-current={index === step ? 'step' : undefined}>{label}</li>)}</ol>;
}
