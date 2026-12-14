export type Service = { id: number; name: string; price: number; duration: number };

export type Salon = {
  id: number;
  name: string;
  address: string;
  latitude: number;
  longitude: number;
  rating: number | null;
  reviews: number | null;
  services: Service[];
};

export type Slot = { scheduleId: number; masterId: number; masterName: string; startsAt: string };
export type CalendarShift = { date: string; masterId: number; masterName: string };
export type CalendarAvailability = { firstDay: string; lastDay: string; shifts: CalendarShift[]; slots: Slot[] };

export type Hold = { token: string; expiresAt: string };

export type Visit = {
  id: number;
  salon: string;
  address: string;
  service: string;
  masterName: string;
  startsAt: string;
  duration: number;
  price: number;
};
