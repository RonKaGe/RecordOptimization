import type { Role } from './roles.ts';

export const registrationLimits = { name: 25, middleName: 100, phoneDigits: 11 };

export function fitsPhoneDigitLimit(value: string) {
  return (value.match(/\p{Nd}/gu)?.length ?? 0) <= registrationLimits.phoneDigits;
}

export type Registration = {
  firstName: string;
  lastName: string;
  middleName: string;
  phone: string;
  role: Role;
};

export type Account = {
  id: number;
  email: string;
  phone: string;
  firstName: string | null;
  lastName: string | null;
  middleName: string | null;
  roles: Role[];
};
