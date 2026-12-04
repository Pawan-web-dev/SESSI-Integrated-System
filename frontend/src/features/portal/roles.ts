/**
 * Staff roles and the portal each one works in. Mirror of backend app/core/roles.py: keep the two in step.
 *
 *   super_admin  -> Super Admin portal  (#/super)        Directorates, staff accounts, partner keys, audit trail
 *   admin        -> Admin portal        (#/admin)        head office: every Directorate's data
 *   officer      -> Admin portal        (#/admin)        same data, cannot issue partner keys
 *   directorate  -> Directorate portal  (#/directorate)  only the establishments of their own Directorate
 *
 * What data a role sees is enforced by the server (backend app/services/scope.py); this file only decides which page to open.
 */
import { ROUTES } from '@/app/routes';

export type PortalKey = 'super' | 'admin' | 'directorate';

export const PORTAL_ROUTE: Record<PortalKey, string> = {
  super: ROUTES.superAdmin,
  admin: ROUTES.admin,
  directorate: ROUTES.directorate,
};

/** The portal a role lands in after signing in. */
export function homePortal(role: string): PortalKey {
  if (role === 'super_admin') return 'super';
  if (role === 'directorate') return 'directorate';
  return 'admin';
}

/** May this role open this portal? (a super admin may also open the Admin portal to work with all data) */
export function canOpen(role: string, portal: PortalKey): boolean {
  if (portal === 'super') return role === 'super_admin';
  if (portal === 'directorate') return role === 'directorate';
  return role === 'admin' || role === 'officer' || role === 'super_admin';
}

export const ROLE_LABEL: Record<string, string> = {
  super_admin: 'Super admin',
  admin: 'Head office admin',
  officer: 'Head office officer',
  directorate: 'Directorate staff',
};
