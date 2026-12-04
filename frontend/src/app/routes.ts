/** URL of every page (hash routes, same as the design: #/login, #/register, ...). */
export const ROUTES = {
  home: '/',
  login: '/login',
  register: '/register',
  applicationSubmitted: '/welcome',
  correct: '/correct',
  inbox: '/inbox',
  /** staff portals: one per kind of staff (see features/portal/roles.ts) */
  admin: '/admin',
  directorate: '/directorate',
  superAdmin: '/super',
  dashboard: '/dashboard',
} as const;

export type RouteKey = keyof typeof ROUTES;
