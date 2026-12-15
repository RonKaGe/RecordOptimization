import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import type { Account, Registration } from '../shared/account.ts';
import type { Role } from '../shared/roles.ts';
import type { CalendarAvailability, Hold, Salon, Slot, Visit } from '../shared/visit.ts';

const isWeb = Platform.OS === 'web';
const tokenKey = 'record_session';
const apiUrl = isWeb ? '' : process.env.EXPO_PUBLIC_API_URL?.replace(/\/$/, '');

export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string) {
    super(message);
  }
}

async function request<T>(path: string, body?: object, section = 'auth'): Promise<T> {
  if (apiUrl === undefined) throw new Error('Укажи EXPO_PUBLIC_API_URL в файле .env.');
  const token = isWeb ? null : await SecureStore.getItemAsync(tokenKey);
  const headers: Record<string, string> = {};
  if (body) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;

  const response = await fetch(`${apiUrl}/api/${section}/${path}`, {
    method: body ? 'POST' : 'GET',
    headers,
    body: body ? JSON.stringify(body) : undefined,
  }).catch(() => { throw new Error('Сервер недоступен. Проверь, что он запущен.'); });

  const data = response.status === 204 ? undefined : await response.json();
  if (!response.ok) throw new ApiError(data.error, response.status, data.code);
  return data;
}

export function requestLoginCode(email: string) {
  return request<{ delivery: 'email' | 'terminal' }>('code', { email });
}

export async function verifyLoginCode(email: string, code: string, registration?: Registration) {
  try {
    const result = await request<{ account: Account; token?: string }>('verify', {
      email, code, registration, session: isWeb ? 'cookie' : 'bearer',
    });
    if (!isWeb && result.token) await SecureStore.setItemAsync(tokenKey, result.token);
    return result.account;
  } catch (error) {
    if (error instanceof ApiError && error.code === 'registration_required') return null;
    throw error;
  }
}

export async function loadAccount() {
  try {
    return (await request<{ account: Account }>('me')).account;
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return null;
    throw error;
  }
}

export async function addAccountRole(role: Role) {
  return (await request<{ account: Account }>('roles', { role })).account;
}

export async function logout() {
  await request('logout', {});
  if (!isWeb) await SecureStore.deleteItemAsync(tokenKey);
}

export function loadSalons() {
  return request<Salon[]>('salons', undefined, 'demo');
}

export function loadSlots(serviceId: number) {
  return request<Slot[]>(`slots?service=${serviceId}`, undefined, 'demo');
}

export function loadCalendar(serviceId: number) {
  return request<CalendarAvailability>(`calendar?service=${serviceId}`, undefined, 'demo');
}

export function holdSlot(serviceId: number, slot: Slot, fromQr: boolean) {
  return request<Hold>('hold', {
    serviceId, scheduleId: slot.scheduleId, startsAt: slot.startsAt, source: fromQr ? 'qr' : 'website',
  }, 'demo');
}

export function confirmVisit(token: string) {
  return request<Visit>('confirm', { token }, 'demo');
}

export function releaseHold(token: string) {
  return request('release', { token }, 'demo');
}

export function myVisits() {
  return request<Visit[]>('mine', undefined, 'demo');
}
