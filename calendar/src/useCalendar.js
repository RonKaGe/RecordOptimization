import { useEffect, useState } from 'react';
import { initialModel } from './calendar.js';

const connectionError = 'Не удалось связаться с календарём. Проверь подключение и попробуй ещё раз.';

export function useCalendar() {
  const [snapshot, setSnapshot] = useState(() => ({ model: initialModel(), revision: -1 }));
  const [offline, setOffline] = useState(false);

  function update(next) {
    setSnapshot((previous) => next.revision > previous.revision ? next : previous);
  }

  useEffect(() => {
    const controller = new AbortController();
    let timer;
    async function refresh() {
      try {
        const response = await fetch('/api/calendar', { signal: controller.signal, cache: 'no-store' });
        if (!response.ok) throw new Error('Calendar unavailable');
        update(await response.json());
        setOffline(false);
      } catch {
        if (!controller.signal.aborted) setOffline(true);
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(refresh, 800);
      }
    }
    refresh();
    return () => { controller.abort(); clearTimeout(timer); };
  }, []);

  async function send(command) {
    try {
      const response = await fetch('/api/calendar', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(command),
      });
      const next = await response.json();
      update(next);
      return response.ok ? '' : next.error || connectionError;
    } catch {
      return connectionError;
    }
  }

  return { model: snapshot.model, offline, send };
}
