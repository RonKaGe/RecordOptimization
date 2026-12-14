import type { PoolClient } from 'pg';
import { db, inTransaction } from '../server/db.ts';

const salons = [
  { name: 'Точка формы', address: 'ул. Куйбышева, 84', latitude: 53.1954, longitude: 50.0999, price: 1500, rating: 4.9, reviews: 128, master: 'Анна', start: '17:30' },
  { name: 'Линия', address: 'ул. Фрунзе, 96', latitude: 53.1939, longitude: 50.0972, price: 1200, rating: 4.8, reviews: 76, master: 'Мария', start: '18:15' },
  { name: 'Студия 22', address: 'ул. Ленинградская, 22', latitude: 53.1949, longitude: 50.0943, price: 1800, rating: 4.9, reviews: 53, master: 'Елена', start: '19:00' },
  { name: 'Бережно', address: 'ул. Фрунзе, 128', latitude: 53.1982, longitude: 50.1057, price: 1400, rating: 4.7, reviews: 42, master: 'Ольга', start: '17:00' },
  { name: 'Ритм', address: 'ул. Льва Толстого, 62', latitude: 53.1943, longitude: 50.1023, price: 1300, rating: 4.6, reviews: 31, master: 'Наталья', start: '16:15' },
  { name: 'У Волги', address: 'ул. Максима Горького, 107', latitude: 53.1937, longitude: 50.0899, price: 1600, rating: 4.9, reviews: 65, master: 'Алина', start: '17:00' },
  { name: 'Стрижка и стиль', address: 'ул. Куйбышева, 128', latitude: 53.1975, longitude: 50.1050, price: 2100, rating: 4.8, reviews: 96, master: 'Ирина', start: '18:00' },
];

async function sampleUser(client: PoolClient, number: number, firstName: string) {
  const { rows: [user] } = await client.query<{ id: number }>(`
    INSERT INTO users (email, phone, first_name, last_name)
    VALUES ($1, $2, $3, 'Демо') ON CONFLICT (lower(email)) DO UPDATE SET email = EXCLUDED.email RETURNING id
  `, [`samara-${number}@booking-demo.invalid`, `120255501${number}`, firstName]);
  return user.id;
}

try {
  const points = await inTransaction(async (client) => {
    await client.query('SELECT pg_advisory_xact_lock(20261206)');
    const ownerId = await sampleUser(client, 70, 'Администратор');
    const pointIds: number[] = [];

    for (const [index, salon] of salons.entries()) {
      let { rows: [org] } = await client.query<{ id: number }>(
        'SELECT id FROM organizations WHERE owner_id = $1 AND name = $2', [ownerId, salon.name],
      );
      if (!org) ({ rows: [org] } = await client.query<{ id: number }>(
        'INSERT INTO organizations (owner_id, name) VALUES ($1, $2) RETURNING id', [ownerId, salon.name],
      ));
      const address = `Самара, ${salon.address}`;
      let { rows: [point] } = await client.query<{ id: number }>(
        'SELECT id FROM locations WHERE organization_id = $1 AND address = $2', [org.id, address],
      );
      if (!point) ({ rows: [point] } = await client.query<{ id: number }>(`
        INSERT INTO locations (organization_id, address, latitude, longitude, admin_phone, rating, review_count)
        VALUES ($1, $2, $3, $4, '12025550170', $5, $6) RETURNING id
      `, [org.id, address, salon.latitude, salon.longitude, salon.rating, salon.reviews]));
      pointIds.push(point.id);

      for (const [name, price, duration] of [
        ['Женская стрижка', salon.price, 60], ['Мужская стрижка', salon.price - 200, 45], ['Стрижка чёлки', 500, 20],
      ]) {
        await client.query(`INSERT INTO services (location_id, name, price, duration_minutes)
          SELECT $1, $2::varchar, $3, $4 WHERE NOT EXISTS (SELECT 1 FROM services WHERE location_id = $1 AND name = $2)`,
        [point.id, name, price, duration]);
      }

      const userId = await sampleUser(client, 71 + index, salon.master);
      const { rows: [master] } = await client.query<{ id: number }>(`
        INSERT INTO master_profiles (user_id) VALUES ($1)
        ON CONFLICT (user_id) DO UPDATE SET user_id = EXCLUDED.user_id RETURNING id
      `, [userId]);
      await client.query(`INSERT INTO master_locations (master_id, location_id, started_on)
        VALUES ($1, $2, CURRENT_DATE) ON CONFLICT DO NOTHING`, [master.id, point.id]);
      await client.query(`INSERT INTO master_services (master_id, service_id)
        SELECT $1, id FROM services WHERE location_id = $2 ON CONFLICT DO NOTHING`, [master.id, point.id]);
      await client.query(`INSERT INTO schedules (master_id, location_id, work_date, shift_start, shift_end, approval_status)
        SELECT $1, $2, (clock_timestamp() AT TIME ZONE 'Europe/Samara')::date + days, $3::time, '21:00', 'approved'
        FROM generate_series(0, 7) days WHERE NOT EXISTS (SELECT 1 FROM schedules WHERE master_id = $1 AND location_id = $2
          AND work_date = (clock_timestamp() AT TIME ZONE 'Europe/Samara')::date + days)`, [master.id, point.id, salon.start]);
    }
    return pointIds;
  });
  console.log(`Демо «Рядом» готово. Первая точка: http://localhost:${process.env.PORT ?? 3000}/?point=${points[0]}`);
} finally {
  await db.end();
}
