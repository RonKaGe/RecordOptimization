import { readFile } from 'node:fs/promises';
import { db } from '../server/db.ts';

try {
  const { rows: [state] } = await db.query(
    "SELECT to_regclass('public.users') IS NOT NULL AS initialized",
  );
  if (!state.initialized) {
    const schema = await readFile(new URL('./schema.sql', import.meta.url), 'utf8');
    await db.query(schema);
  }
  const migration = await readFile(new URL('./migrations/001_email_auth.sql', import.meta.url), 'utf8');
  await db.query(migration);
  console.log('Таблицы регистрации готовы.');
} finally {
  await db.end();
}
