import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import type { PoolClient } from 'pg';
import type { Account, Registration } from '../shared/account.ts';
import { roleLabels, type Role } from '../shared/roles.ts';
import { db, inTransaction } from './db.ts';
import { deliverCode } from './mail.ts';

const codeSecret = process.env.AUTH_CODE_SECRET ?? '';
if (codeSecret.length < 32) {
  throw new Error('Укажи AUTH_CODE_SECRET длиной от 32 символов в файле .env.');
}

export const sessionAge = 30 * 24 * 60 * 60 * 1000;
const publicRoles = Object.keys(roleLabels);

function hashCode(email: string, code: string) {
  return createHmac('sha256', codeSecret).update(`${email}:${code}`).digest();
}

function hashToken(token: string) {
  return createHash('sha256').update(token).digest();
}

export async function requestCode(email: string) {
  const code = randomInt(1_000_000).toString().padStart(6, '0');
  const codeHash = hashCode(email, code);
  const saved = await db.query(`
    INSERT INTO auth_codes (email, code_hash, attempts_left, expires_at, next_send_at)
    VALUES ($1, $2, 5, now() + interval '5 minutes', now() + interval '1 minute')
    ON CONFLICT (email) DO UPDATE SET
      code_hash = EXCLUDED.code_hash,
      attempts_left = EXCLUDED.attempts_left,
      expires_at = EXCLUDED.expires_at,
      next_send_at = EXCLUDED.next_send_at
    WHERE auth_codes.next_send_at <= clock_timestamp()
  `, [email, codeHash]);
  if (saved.rowCount === 0) return 'wait';

  try {
    await deliverCode(email, code);
    return 'sent';
  } catch (error) {
    await db.query('UPDATE auth_codes SET code_hash = NULL WHERE email = $1 AND code_hash = $2', [
      email, codeHash,
    ]);
    console.error('Ошибка отправки письма.', error instanceof Error ? error.message : error);
    return 'delivery_failed';
  }
}

async function findAccount(connection: Pick<PoolClient, 'query'>, userId: number) {
  const { rows: [account] } = await connection.query<Account>(`
    SELECT users.id, users.email,
      CASE WHEN users.phone ~ '^[0-9]+$' THEN '+' || users.phone ELSE users.phone END AS phone,
      users.first_name AS "firstName",
      users.last_name AS "lastName", users.middle_name AS "middleName",
      ARRAY(
        SELECT roles.name FROM roles
        JOIN user_roles ON user_roles.role_id = roles.id
        WHERE user_roles.user_id = users.id AND roles.name = ANY($2::text[])
        ORDER BY roles.id
      ) AS roles
    FROM users WHERE users.id = $1
  `, [userId, publicRoles]);
  return account;
}

export async function saveRole(client: PoolClient, userId: number, role: Role) {
  await client.query(`
    INSERT INTO user_roles (user_id, role_id)
    SELECT $1, id FROM roles WHERE name = $2
    ON CONFLICT DO NOTHING
  `, [userId, role]);
  if (role === 'master') {
    await client.query('INSERT INTO master_profiles (user_id) VALUES ($1) ON CONFLICT DO NOTHING', [
      userId,
    ]);
  }
}

type Verification =
  | { kind: 'invalid_code' | 'registration_required' | 'phone_in_use' }
  | { kind: 'signed_in'; account: Account; token: string };

export function verifyCode(email: string, code: string, registration?: Registration) {
  return inTransaction<Verification>(async (client) => {
    const { rows: [challenge] } = await client.query<{
      code_hash: Buffer | null;
      attempts_left: number;
      expires_at: Date;
    }>(`
      SELECT code_hash, attempts_left, expires_at FROM auth_codes WHERE email = $1 FOR UPDATE
    `, [email]);
    if (!challenge?.code_hash || !challenge.attempts_left || challenge.expires_at <= new Date()) {
      return { kind: 'invalid_code' };
    }
    if (!timingSafeEqual(challenge.code_hash, hashCode(email, code))) {
      await client.query('UPDATE auth_codes SET attempts_left = attempts_left - 1 WHERE email = $1', [email]);
      return { kind: 'invalid_code' };
    }

    const { rows: [existing] } = await client.query<{ id: number }>(
      'SELECT id FROM users WHERE lower(email) = $1', [email],
    );
    let userId = existing?.id;
    if (!userId) {
      if (!registration) return { kind: 'registration_required' };

      const { firstName, lastName, middleName, phone, role } = registration;
      const { rows: [created] } = await client.query<{ id: number }>(`
        INSERT INTO users (email, phone, first_name, last_name, middle_name)
        VALUES ($1, $2, $3, $4, $5) ON CONFLICT (phone) DO NOTHING RETURNING id
      `, [email, phone, firstName, lastName, middleName || null]);
      if (!created) return { kind: 'phone_in_use' };

      userId = created.id;
      await saveRole(client, userId, role);
    }

    const token = randomBytes(32).toString('base64url');
    await client.query('INSERT INTO auth_sessions (token_hash, user_id, expires_at) VALUES ($1, $2, $3)', [
      hashToken(token), userId, new Date(Date.now() + sessionAge),
    ]);
    await client.query('UPDATE auth_codes SET code_hash = NULL WHERE email = $1', [email]);
    return { kind: 'signed_in', account: await findAccount(client, userId), token };
  });
}

async function sessionUserId(token: string | undefined) {
  if (!token || !/^[\w-]{43}$/.test(token)) return;
  const { rows: [session] } = await db.query<{ user_id: number }>(`
    SELECT user_id FROM auth_sessions WHERE token_hash = $1 AND expires_at > now()
  `, [hashToken(token)]);
  return session?.user_id;
}

export async function currentAccount(token: string | undefined) {
  const userId = await sessionUserId(token);
  return userId ? findAccount(db, userId) : null;
}

export async function addRole(token: string | undefined, role: Role) {
  const userId = await sessionUserId(token);
  if (!userId) return null;
  return inTransaction(async (client) => {
    await saveRole(client, userId, role);
    return findAccount(client, userId);
  });
}

export async function signOut(token: string | undefined) {
  if (token && /^[\w-]{43}$/.test(token)) {
    await db.query('DELETE FROM auth_sessions WHERE token_hash = $1', [hashToken(token)]);
  }
}
