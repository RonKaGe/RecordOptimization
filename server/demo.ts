import { createHash, randomBytes } from 'node:crypto';
import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import type { CalendarAvailability, Salon, Slot, Visit } from '../shared/visit.ts';
import { currentAccount, saveRole } from './auth.ts';
import { db, inTransaction } from './db.ts';
import { readToken } from './routes.ts';

export const demoRoutes = Router();
const localNow = `clock_timestamp() AT TIME ZONE 'Europe/Samara'`;
const calendarNow = `statement_timestamp() AT TIME ZONE 'Europe/Samara'`;
const firstDay = `(${calendarNow})::date`;
const lastDay = `(${firstDay} + 13)`;
const timeUnavailable = { code: 'slot_unavailable', error: 'Это время уже недоступно. Выберите другое окно.' };
const holdLimit = rateLimit({ windowMs: 600_000, limit: 12, legacyHeaders: false,
  message: { error: 'Слишком много попыток записи. Попробуйте чуть позже.' } });

const shiftsSql = `
  SELECT s.id AS schedule_id, s.master_id, s.location_id,
    concat_ws(' ', u.first_name, u.last_name) AS master_name,
    s.work_date, s.work_date + s.shift_start AS shift_start, s.work_date + s.shift_end AS shift_end,
    make_interval(mins => v.duration_minutes) AS duration
  FROM schedules s
  JOIN services v ON v.location_id = s.location_id AND v.id = $1
  JOIN master_services ms ON ms.master_id = s.master_id AND ms.service_id = v.id
  JOIN master_profiles m ON m.id = s.master_id
  JOIN users u ON u.id = m.user_id
  JOIN locations l ON l.id = s.location_id
  JOIN organizations o ON o.id = l.organization_id AND o.subscription_active
  WHERE s.approval_status = 'approved'
    AND s.work_date BETWEEN ${firstDay} AND ${lastDay}
`;

// Календарь, ближайшие окна и создание брони используют одну проверку доступности.
function freeSlotsSql(shifts: string) {
  return `
    SELECT s.schedule_id, s.master_id, s.location_id, s.master_name,
      t.start_time, t.start_time + s.duration AS end_time
    FROM ${shifts} s
    CROSS JOIN LATERAL generate_series(s.shift_start, s.shift_end - s.duration,
      interval '15 minutes') AS t(start_time)
    WHERE t.start_time > (${calendarNow})
    AND NOT EXISTS (SELECT 1 FROM active_booking_intervals b WHERE b.master_id = s.master_id
      AND b.ends_at > t.start_time AND b.starts_at < t.start_time + s.duration)
  `;
}

function slotListSql(shifts: string) {
  return `
    SELECT DISTINCT ON (start_time, master_id) schedule_id AS "scheduleId", master_id AS "masterId", master_name AS "masterName",
      to_char(start_time, 'YYYY-MM-DD"T"HH24:MI:SS') AS "startsAt"
    FROM (${freeSlotsSql(shifts)}) slots ORDER BY start_time, master_id, schedule_id
  `;
}

const visitSql = `
  SELECT b.id, o.name AS salon, l.address, v.name AS service, v.price, v.duration_minutes AS duration,
    concat_ws(' ', u.first_name, u.last_name) AS "masterName",
    to_char(b.starts_at, 'YYYY-MM-DD"T"HH24:MI:SS') AS "startsAt"
  FROM bookings b
  JOIN locations l ON l.id = b.location_id
  JOIN organizations o ON o.id = l.organization_id
  JOIN services v ON v.id = b.service_id
  JOIN master_profiles m ON m.id = b.master_id
  JOIN users u ON u.id = m.user_id
`;

function validId(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= 2147483647;
}

function tokenHash(token: unknown) {
  return typeof token === 'string' && /^[\w-]{43}$/.test(token)
    ? createHash('sha256').update(token).digest() : null;
}

demoRoutes.use((request, response, next) => {
  response.set('Cache-Control', 'no-store');
  if (request.method === 'POST' && !request.is('application/json')) {
    return response.status(415).json({ error: 'Отправьте данные в формате JSON.' });
  }
  next();
});

demoRoutes.get('/salons', async (_request, response) => {
  const { rows } = await db.query<Salon>(`
    SELECT l.id, o.name, l.address, l.latitude, l.longitude, l.rating::float AS rating, l.review_count AS reviews,
      json_agg(json_build_object('id', v.id, 'name', v.name, 'price', v.price,
        'duration', v.duration_minutes) ORDER BY v.id) AS services
    FROM locations l JOIN organizations o ON o.id = l.organization_id AND o.subscription_active
    JOIN services v ON v.location_id = l.id
    WHERE l.address LIKE 'Самара,%'
    GROUP BY l.id, o.name ORDER BY l.id
  `);
  response.json(rows);
});

demoRoutes.get('/slots', async (request, response) => {
  const serviceId = typeof request.query.service === 'string' ? Number(request.query.service) : NaN;
  if (!validId(serviceId)) return response.status(400).json({ error: 'Выберите услугу.' });
  const { rows } = await db.query<Slot>(slotListSql(`(${shiftsSql})`), [serviceId]);
  response.json(rows);
});

demoRoutes.get('/calendar', async (request, response) => {
  const serviceId = typeof request.query.service === 'string' ? Number(request.query.service) : NaN;
  if (!validId(serviceId)) return response.status(400).json({ error: 'Выберите услугу.' });
  const { rows: [calendar] } = await db.query<CalendarAvailability>(`
    WITH shifts AS (${shiftsSql})
    SELECT to_char(${firstDay}, 'YYYY-MM-DD') AS "firstDay", to_char(${lastDay}, 'YYYY-MM-DD') AS "lastDay",
      COALESCE((SELECT json_agg(day ORDER BY day.date, day."masterName", day."masterId") FROM (
        SELECT DISTINCT to_char(work_date, 'YYYY-MM-DD') AS date, master_id AS "masterId", master_name AS "masterName"
        FROM shifts
      ) day), '[]'::json) AS shifts,
      COALESCE((SELECT json_agg(slot ORDER BY slot."startsAt", slot."masterId") FROM (${slotListSql('shifts')}) slot), '[]'::json) AS slots
  `, [serviceId]);
  response.json(calendar);
});

demoRoutes.post('/hold', holdLimit, async (request, response) => {
  const { serviceId, scheduleId, startsAt, source } = request.body ?? {};
  if (!validId(serviceId) || !validId(scheduleId) || typeof startsAt !== 'string'
    || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(startsAt)) {
    return response.status(400).json({ error: 'Выберите услугу и время.' });
  }
  const token = randomBytes(32).toString('base64url');
  try {
    const { rows: [hold] } = await db.query(`
      INSERT INTO bookings (schedule_id, master_id, location_id, service_id, starts_at, ends_at,
        status, hold_token_hash, source_id)
      SELECT schedule_id, master_id, location_id, $1, start_time, end_time, 'reserved', $4,
        (SELECT id FROM booking_sources WHERE name = $5 AND organization_id IS NULL)
      FROM (${freeSlotsSql(`(${shiftsSql})`)}) slots
      WHERE schedule_id = $2 AND to_char(start_time, 'YYYY-MM-DD"T"HH24:MI:SS') = $3
      RETURNING reserved_until AS "expiresAt"
    `, [serviceId, scheduleId, startsAt, tokenHash(token), source === 'qr' ? 'qr' : 'website']);
    if (hold) return response.status(201).json({ token, expiresAt: hold.expiresAt });
  } catch (error) {
    if (!(error && typeof error === 'object' && 'code' in error && error.code === '23P01')) throw error;
  }
  response.status(409).json(timeUnavailable);
});

demoRoutes.post('/release', async (request, response) => {
  const hash = tokenHash(request.body?.token);
  if (hash) await db.query(`UPDATE bookings SET status = 'cancelled', hold_token_hash = NULL
    WHERE hold_token_hash = $1 AND status = 'reserved'`, [hash]);
  response.sendStatus(204);
});

demoRoutes.post('/confirm', async (request, response) => {
  const account = await currentAccount(readToken(request));
  if (!account) return response.status(401).json({ error: 'Войдите, чтобы подтвердить запись.' });
  const hash = tokenHash(request.body?.token);
  if (!hash) return response.status(400).json({ error: 'Бронь не найдена.' });

  const visit = await inTransaction(async (client) => {
    const name = [account.lastName, account.firstName, account.middleName].filter(Boolean).join(' ');
    const { rowCount } = await client.query(`UPDATE bookings SET status = 'confirmed', client_id = $2,
      created_by_user_id = $2, client_name = left($3, 100), client_phone = $4
      WHERE hold_token_hash = $1 AND status = 'reserved' AND reserved_until > clock_timestamp()
        AND starts_at > (${localNow}) AND EXISTS (
          SELECT 1 FROM schedules s JOIN locations l ON l.id = s.location_id JOIN organizations o ON o.id = l.organization_id
          WHERE s.id = bookings.schedule_id AND s.approval_status = 'approved' AND o.subscription_active
            AND bookings.starts_at >= s.work_date + s.shift_start AND bookings.ends_at <= s.work_date + s.shift_end
        )`, [hash, account.id, name, account.phone.replace(/\D/g, '')]);
    if (rowCount) await saveRole(client, account.id, 'client');
    const { rows: [saved] } = await client.query<Visit>(`${visitSql}
      WHERE b.hold_token_hash = $1 AND b.client_id = $2 AND b.status = 'confirmed'`, [hash, account.id]);
    return saved;
  }).catch((error: unknown) => {
    if (error instanceof Error && error.message === 'An expired or cancelled reservation cannot be confirmed') return null;
    throw error;
  });
  if (!visit) return response.status(409).json(timeUnavailable);
  response.json(visit);
});

demoRoutes.get('/mine', async (request, response) => {
  const account = await currentAccount(readToken(request));
  if (!account) return response.status(401).json({ error: 'Войдите, чтобы увидеть записи.' });
  const { rows } = await db.query<Visit>(`${visitSql}
    WHERE b.client_id = $1 AND b.status = 'confirmed' ORDER BY b.starts_at`, [account.id]);
  response.json(rows);
});
