// people.ts — how roles and people are named across the platform.
// Roles: Delegate, Chair, Admin, Sec Member. Admin and Sec Member have the same
// powers (the database's is_admin() agrees).

export const ROLES = ['Delegate', 'Chair', 'Sec Member', 'Admin'] as const;
export const isAdminRole = (role?: string | null) => role === 'Admin' || role === 'Sec Member';
export const isStaffRole = (role?: string | null) => !!role && role !== 'Delegate';

type P = { role?: string | null; delegation?: string | null; full_name?: string | null; position?: string | null } | null | undefined;

/** Main name: a delegate's country, otherwise the person's name. */
export function displayName(u: P): string {
  if (!u) return 'Someone';
  if (u.role === 'Delegate') return u.delegation || 'Delegate';
  return u.full_name || u.position || u.delegation || u.role || 'Someone';
}

/** What they are: "Head Chair", "Sec Member", "Delegate". */
export function roleLabel(u: P): string {
  if (!u) return '';
  if (u.role === 'Delegate') return 'Delegate';
  return u.position || u.role || '';
}

/** One line for chat and lists: "Germany", or "Dheer Nair · Head Chair". */
export function nameWithRole(u: P): string {
  if (!u) return 'Someone';
  if (u.role === 'Delegate') return displayName(u);
  const n = u.full_name, r = roleLabel(u);
  return n ? `${n} · ${r}` : r || displayName(u);
}
