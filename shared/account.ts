import type { Role } from './roles.ts';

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
