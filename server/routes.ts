import { Router, type Request } from 'express';
import { rateLimit } from 'express-rate-limit';
import { parsePhoneNumberFromString } from 'libphonenumber-js';
import validator from 'validator';
import { fitsPhoneDigitLimit, registrationLimits, type Registration } from '../shared/account.ts';
import { isCyrillicName } from '../shared/names.ts';
import { isRole } from '../shared/roles.ts';
import { addRole, currentAccount, requestCode, sessionAge, signOut, verifyCode } from './auth.ts';
import { codeDelivery } from './mail.ts';

export const authRoutes = Router();
const sessionCookie = 'record_session';
const cookieOptions = {
  httpOnly: true,
  sameSite: 'lax' as const,
  secure: process.env.NODE_ENV === 'production',
};
const sendLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Слишком много запросов. Попробуй позже.' },
});

function cleanText(value: unknown) {
  return typeof value === 'string' ? value.trim() : '';
}

function readEmail(value: unknown) {
  const email = cleanText(value).toLowerCase();
  return email.length <= 254 && validator.isEmail(email) ? email : null;
}

export function readToken(request: Request): string | undefined {
  const authorization = request.get('authorization');
  if (authorization?.startsWith('Bearer ')) return authorization.slice(7);
  return request.cookies[sessionCookie];
}

authRoutes.use((request, response, next) => {
  response.set('Cache-Control', 'no-store');
  if (request.method === 'POST' && !request.is('application/json')) {
    response.status(415).json({ error: 'Отправь данные в формате JSON.' });
    return;
  }
  next();
});

authRoutes.post('/code', sendLimit, async (request, response) => {
  const email = readEmail(request.body?.email);
  if (!email) return response.status(400).json({ error: 'Введи корректный адрес электронной почты.' });

  const result = await requestCode(email);
  if (result === 'wait') return response.status(429).json({ error: 'Новый код можно запросить через минуту.' });
  if (result === 'delivery_failed') {
    return response.status(502).json({ error: 'Письмо не отправилось. Попробуй через минуту.' });
  }
  response.json({ delivery: codeDelivery });
});

authRoutes.post('/verify', async (request, response) => {
  const email = readEmail(request.body?.email);
  const code = cleanText(request.body?.code);
  if (!email || !/^\d{6}$/.test(code)) {
    return response.status(400).json({ error: 'Проверь адрес почты и шестизначный код.' });
  }

  let registration: Registration | undefined;
  const profile = request.body?.registration;
  if (profile) {
    const firstName = cleanText(profile.firstName).normalize('NFC');
    const lastName = cleanText(profile.lastName).normalize('NFC');
    const middleName = cleanText(profile.middleName).normalize('NFC');
    if (!firstName || !lastName) {
      return response.status(400).json({ error: 'Введи имя и фамилию.' });
    }
    if (firstName.length > registrationLimits.name || lastName.length > registrationLimits.name) {
      return response.status(400).json({ error: `Имя и фамилия могут содержать до ${registrationLimits.name} символов каждое.` });
    }
    if (middleName.length > registrationLimits.middleName) {
      return response.status(400).json({ error: `Отчество может содержать до ${registrationLimits.middleName} символов.` });
    }
    if (typeof (profile.middleName ?? '') !== 'string'
      || !isCyrillicName(firstName) || !isCyrillicName(lastName) || (middleName && !isCyrillicName(middleName))) {
      return response.status(400).json({ error: 'В ФИО допустимы буквы кириллицы и дефис между частями слова.' });
    }
    const phoneText = cleanText(profile.phone);
    if (!fitsPhoneDigitLimit(phoneText)) {
      return response.status(400).json({ error: `Номер телефона может содержать до ${registrationLimits.phoneDigits} цифр.` });
    }
    const phone = parsePhoneNumberFromString(phoneText, { defaultCountry: 'RU', extract: false });
    if (!phone?.isValid()) return response.status(400).json({ error: 'Введи корректный номер телефона.' });
    const phoneDigits = phone.number.slice(1);
    if (phoneDigits.length !== registrationLimits.phoneDigits) {
      return response.status(400).json({ error: `Номер телефона с кодом страны должен содержать ${registrationLimits.phoneDigits} цифр.` });
    }
    if (!isRole(profile.role)) return response.status(400).json({ error: 'Выбери роль.' });
    registration = { firstName, lastName, middleName, phone: phoneDigits, role: profile.role };
  }

  const result = await verifyCode(email, code, registration);
  if (result.kind === 'registration_required') {
    return response.status(409).json({ code: result.kind, error: 'Заполни данные для регистрации.' });
  }
  if (result.kind === 'phone_in_use') {
    return response.status(409).json({ error: 'Этот номер уже связан с аккаунтом. Укажи другой.' });
  }
  if (result.kind !== 'signed_in') {
    return response.status(400).json({ error: 'Код неверен, истёк или уже использован.' });
  }
  if (request.body.session === 'bearer') {
    return response.json({ account: result.account, token: result.token });
  }
  response.cookie(sessionCookie, result.token, { ...cookieOptions, maxAge: sessionAge });
  response.json({ account: result.account });
});

authRoutes.get('/me', async (request, response) => {
  const account = await currentAccount(readToken(request));
  if (!account) return response.status(401).json({ error: 'Войди в аккаунт.' });
  response.json({ account });
});

authRoutes.post('/roles', async (request, response) => {
  const role = request.body?.role;
  if (!isRole(role)) return response.status(400).json({ error: 'Выбери доступную роль.' });
  const account = await addRole(readToken(request), role);
  if (!account) return response.status(401).json({ error: 'Войди в аккаунт.' });
  response.json({ account });
});

authRoutes.post('/logout', async (request, response) => {
  await signOut(readToken(request));
  response.clearCookie(sessionCookie, cookieOptions).sendStatus(204);
});
