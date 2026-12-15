import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import type { Salon } from '../../shared/visit.ts';
import { priceLabel } from './format.ts';

export type Pin = { salon: Salon; price: number };

const desktopPins: Record<string, [number, number]> = {
  'Точка формы': [462, 292], 'Линия': [338, 195], 'Студия 22': [610, 228], 'Бережно': [701, 126],
  'Ритм': [617, 378], 'У Волги': [322, 445], 'Стрижка и стиль': [476, 475],
};
const mobilePins: Record<string, [number, number]> = {
  'Точка формы': [179, 183], 'Линия': [96, 95], 'Студия 22': [278, 125], 'Бережно': [343, 194],
  'Ритм': [260, 229], 'У Волги': [110, 255], 'Стрижка и стиль': [328, 305],
};

export function Icon({ name }: { name: string }) {
  return <img className="design-icon" src={`/design/${name}.svg`} alt="" />;
}

function schemePoint(salon: Salon, mobile: boolean, detail: boolean) {
  if (detail) return mobile ? L.latLng(-88, 181) : L.latLng(-268, 420);
  const known = (mobile ? mobilePins : desktopPins)[salon.name];
  if (known) return L.latLng(-known[1], known[0]);
  const x = (salon.longitude - 50.08) / .04;
  const y = (53.21 - salon.latitude) / .035;
  return L.latLng(-y * (mobile ? 420 : 655), x * (mobile ? 390 : 802));
}

export function SalonMap({ pins, selected, detail = false, onPick, onSearch }: {
  pins: Pin[];
  selected: number | null;
  detail?: boolean;
  onPick: (id: number) => void;
  onSearch?: (ids: number[]) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const [mobile, setMobile] = useState(() => window.matchMedia('(max-width: 760px)').matches);

  useEffect(() => {
    const query = window.matchMedia('(max-width: 760px)');
    const changed = () => setMobile(query.matches);
    query.addEventListener('change', changed);
    return () => query.removeEventListener('change', changed);
  }, []);

  useEffect(() => {
    if (!container.current) return;
    const width = detail ? (mobile ? 350 : 721) : (mobile ? 390 : 802);
    const height = detail ? (mobile ? 200 : 596) : (mobile ? 420 : 655);
    const bounds = L.latLngBounds([[-height, 0], [0, width]]);
    const current = L.map(container.current, { crs: L.CRS.Simple, zoomControl: false, attributionControl: false,
      scrollWheelZoom: false, zoomSnap: 0, zoomDelta: 0.4, zoomAnimation: false,
      markerZoomAnimation: false, fadeAnimation: false, inertia: false });
    map.current = current;
    L.imageOverlay(`/design/${detail ? 'salon' : 'map'}-${mobile ? 'mobile' : 'desktop'}.svg`, bounds).addTo(current);
    if (mobile && detail) current.setView([-90, 175], Math.log2(container.current.clientWidth / width), { animate: false });
    else current.fitBounds(bounds, { animate: false });
    current.setMinZoom(current.getZoom());
    current.setMaxZoom(current.getZoom() + 2.4);
    current.setMaxBounds(bounds.pad(.18));

    const labels: [string, number, number][] = mobile
      ? [['ул. Куйбышева', 47, 135], ['Струковский сад', 218, 266], ['ул. Льва Толстого', 18, 314]]
      : [['Волга', 55, 154], ['ул. Куйбышева', 320, 157], ['ул. Фрунзе', width - 232, 128],
        ['Струковский сад', width - 170, height - 135], ['ул. Льва Толстого', 220, height - 155]];
    if (!detail || !mobile) for (const [label, x, y] of labels) {
      const element = document.createElement('span');
      element.textContent = label;
      L.marker([-y, x], { icon: L.divIcon({ html: element, className: 'map-label', iconSize: [120, 16], iconAnchor: [0, 0] }),
        interactive: false, keyboard: false }).addTo(current);
    }
    const observer = new ResizeObserver(() => { if (map.current === current) current.invalidateSize({ pan: false }); });
    observer.observe(container.current);
    return () => { observer.disconnect(); map.current = null; current.remove(); };
  }, [mobile, detail]);

  useEffect(() => {
    const current = map.current;
    if (!current) return;
    const markers = L.layerGroup().addTo(current);
    for (const { salon, price } of pins) {
      const label = document.createElement('span');
      label.className = salon.id === selected ? 'price-pin selected' : 'price-pin';
      label.textContent = priceLabel(price);
      L.marker(schemePoint(salon, mobile, detail), {
        icon: L.divIcon({ html: label, className: 'price-marker', iconSize: [78, 35] }),
        title: salon.name, alt: salon.name, zIndexOffset: salon.id === selected ? 100 : 0,
      }).on('click', () => onPick(salon.id)).addTo(markers);
    }
    return () => { if (current.hasLayer(markers)) markers.remove(); };
  }, [pins, selected, mobile, detail, onPick]);

  return <div className={`scheme ${detail ? 'detail-map' : 'search-map'}`}>
    <div className="map-canvas" ref={container} aria-label="Схема парикмахерских Самары" />
    {onSearch && <button className="area-control" onClick={() => {
      const bounds = map.current?.getBounds();
      onSearch(pins.filter(({ salon }) => bounds?.contains(schemePoint(salon, mobile, detail))).map(({ salon }) => salon.id));
    }}><Icon name="locate-small" />Искать в этой области</button>}
    <div className="map-controls">
      <button aria-label="Приблизить" onClick={() => map.current?.zoomIn()}><Icon name="plus" /></button>
      <button aria-label="Отдалить" onClick={() => map.current?.zoomOut()}><Icon name="minus" /></button>
    </div>
    <span className="scheme-label">Схема района</span>
  </div>;
}
