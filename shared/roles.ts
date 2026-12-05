export const roleLabels = {
  client: 'Клиент',
  master: 'Мастер',
  admin: 'Администратор',
} as const;

export type Role = keyof typeof roleLabels;

export function isRole(value: unknown): value is Role {
  return typeof value === 'string' && Object.hasOwn(roleLabels, value);
}
