export const priceLabel = (price: number) => `${price.toLocaleString('ru-RU')} ₽`;
export const clockLabel = (value: string) => value.slice(11, 16);
export const samaraToday = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Samara' });

export function dayLabel(value: string) {
  if (value.slice(0, 10) === samaraToday()) return 'Сегодня';
  return new Date(`${value.slice(0, 10)}T12:00:00+04:00`).toLocaleDateString('ru-RU', {
    timeZone: 'Europe/Samara', day: 'numeric', month: 'long',
  });
}
