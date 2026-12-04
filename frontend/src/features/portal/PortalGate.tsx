/**
 * Wraps a staff portal page. In order: not signed in -> sign-in card; must choose a password -> password card;
 * signed in to the wrong portal -> sent to the right one; otherwise the portal itself.
 */
import { useEffect, type ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { useAppSelector } from '@/app/hooks';
import { PortalFooter } from '@/components/layout/PortalFooter';
import { PortalHeader } from '@/components/layout/PortalHeader';
import { PortalPage } from '@/components/layout/PortalPage';
import { AdminSignInCard } from '@/features/admin/components/AdminSignInCard';
import type { AdminSession } from '@/features/auth/authSlice';
import { ChangePasswordCard } from './ChangePasswordCard';
import { PORTAL_ROUTE, canOpen, homePortal, type PortalKey } from './roles';

interface PortalGateProps {
  portal: PortalKey;
  /** browser tab title and header subtitle, e.g. "Directorate Portal" */
  title: string;
  /** shown on the sign-in card */
  signInHint: string;
  children: (session: AdminSession) => ReactNode;
}

export function PortalGate({ portal, title, signInHint, children }: PortalGateProps) {
  const session = useAppSelector((s) => s.auth.admin);

  useEffect(() => {
    document.title = `${title} | SESSI Sindh`;
  }, [title]);

  if (session && !session.mustChangePassword) {
    if (!canOpen(session.role, portal)) return <Navigate to={PORTAL_ROUTE[homePortal(session.role)]} replace />;
    return <>{children(session)}</>;
  }
  return (
    <PortalPage label={title}>
      <PortalHeader subtitle={title} />
      <div className="wrap">{session ? <ChangePasswordCard /> : <AdminSignInCard hint={signInHint} />}</div>
      <PortalFooter />
    </PortalPage>
  );
}
