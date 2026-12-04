/** Super admin portal (#/super): the system owner. Creates Directorates and their staff accounts, issues partner keys, reads the audit trail. */
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAppDispatch } from '@/app/hooks';
import { ICON } from '@/features/admin/components/ui';
import { PartnersView } from '@/features/admin/views/PartnersView';
import { adminSignedOut, type AdminSession } from '@/features/auth/authSlice';
import { PortalGate } from '@/features/portal/PortalGate';
import { MyAccountView } from '@/features/portal/MyAccountView';
import { PortalShell, type NavItem } from '@/features/portal/PortalShell';
import { PORTAL_ROUTE } from '@/features/portal/roles';
import { AuditTrailView } from '../views/AuditTrailView';
import { DirectoratesView } from '../views/DirectoratesView';
import { OverviewView } from '../views/OverviewView';
import { StaffView } from '../views/StaffView';

type Section = 'overview' | 'directorates' | 'staff' | 'partners' | 'audit' | 'account';

const NAV: (NavItem & { key: Section })[] = [
  { key: 'overview', label: 'Overview', icon: ICON.dashboard, group: 'System', subtitle: 'Every Directorate at a glance' },
  { key: 'directorates', label: 'Directorates', icon: ICON.building, group: 'Manage', subtitle: 'Create Directorates and choose the districts they serve' },
  { key: 'staff', label: 'Staff accounts', icon: ICON.people, group: 'Manage', subtitle: 'Create sign-ins for Directorates and head office, reset passwords' },
  { key: 'partners', label: 'Partner access', icon: ICON.key, group: 'Manage', subtitle: 'API keys for pharmacy and hospital (HMIS) systems' },
  { key: 'audit', label: 'Audit trail', icon: ICON.file, group: 'Records', subtitle: 'Who did what and when' },
  { key: 'account', label: 'My account', icon: ICON.people, group: 'Account', subtitle: 'Your details, e-mail for password reset, and password' },
];

export function SuperAdminPage() {
  return (
    <PortalGate portal="super" title="Super Admin" signInHint="The system owner signs in here to manage Directorates and their staff.">
      {(session) => <SuperAdminWorkspace session={session} />}
    </PortalGate>
  );
}

function SuperAdminWorkspace({ session }: { session: AdminSession }) {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const [section, setSection] = useState<Section>('overview');
  return (
    <PortalShell
      portalName="Super Admin"
      nav={NAV}
      current={section}
      onPick={(key) => setSection(key as Section)}
      user={{ name: session.name, detail: 'Super admin' }}
      onSignOut={() => dispatch(adminSignedOut())}
      links={[{ label: 'Open the Admin portal (all data)', onClick: () => navigate(PORTAL_ROUTE.admin) }]}
    >
      {section === 'overview' ? <OverviewView onOpen={setSection} /> : null}
      {section === 'directorates' ? <DirectoratesView /> : null}
      {section === 'staff' ? <StaffView /> : null}
      {section === 'partners' ? <PartnersView /> : null}
      {section === 'audit' ? <AuditTrailView /> : null}
      {section === 'account' ? <MyAccountView /> : null}
    </PortalShell>
  );
}
