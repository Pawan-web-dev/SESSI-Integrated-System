/**
 * The working screens shared by the Admin portal (head office, every Directorate) and the Directorate portal (one Directorate).
 * Both show the same sections; the server limits the data (backend app/services/scope.py), this file only chooses the menu.
 */
import { useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAppDispatch, useAppSelector } from '@/app/hooks';
import { Alert } from '@/components/ui/Alert';
import { adminSignedOut, type AdminSession } from '@/features/auth/authSlice';
import { MyAccountView } from '@/features/portal/MyAccountView';
import { PortalShell, type NavItem } from '@/features/portal/PortalShell';
import { PORTAL_ROUTE, ROLE_LABEL, type PortalKey } from '@/features/portal/roles';
import { errorMessage } from '@/services/api/errors';
import type { ApplicationStatus } from '@/services/api/types';
import { useGetAdminDashboardQuery, useGetApplicationsQuery } from '../adminApi';
import { applicationStatusChanged, messageShown, reviewClosed, reviewOpened, sectionChanged, type AdminSection } from '../adminSlice';
import { ChangeRequestsReview } from '../components/ChangeRequestsReview';
import { RegistrationsTable } from '../components/RegistrationsTable';
import { ReviewApplicationModal } from '../components/ReviewApplicationModal';
import { ICON, Panel } from '../components/ui';
import { DashboardView } from '../views/DashboardView';
import { AuditsView } from '../views/AuditsView';
import { EmployersView } from '../views/EmployersView';
import { PartnersView } from '../views/PartnersView';
import { WorkersView } from '../views/WorkersView';

const TABS: ApplicationStatus[] = ['pending', 'correction', 'approved', 'rejected'];
const TAB_LABEL: Record<ApplicationStatus, string> = { pending: 'Pending', correction: 'Needs correction', approved: 'Approved', rejected: 'Rejected' };

type OperationsPortal = Exclude<PortalKey, 'super'>;

interface Section extends NavItem {
  key: AdminSection;
  /** portals that show this section (default: both) */
  portals?: OperationsPortal[];
}

const SECTIONS: Section[] = [
  { key: 'dashboard', label: 'Dashboard', icon: ICON.dashboard, group: 'Overview', subtitle: 'Establishments, workforce and collections at a glance' },
  { key: 'employers', label: 'Establishments', icon: ICON.building, group: 'Records', subtitle: 'Registered companies and their employees' },
  { key: 'workers', label: 'Employees & Dependents', icon: ICON.family, group: 'Records', subtitle: 'Find any worker and manage their family members' },
  { key: 'registrations', label: 'Registrations', icon: ICON.file, group: 'Review', subtitle: 'Approve new establishments and issue the EIN' },
  { key: 'changes', label: 'Change Requests', icon: ICON.swap, group: 'Review', subtitle: 'Requests to change registered details' },
  { key: 'audits', label: 'Annual Audits', icon: ICON.file, group: 'Review', subtitle: 'Audit documents, contribution check, shortfall and penalty' },
  // partner keys and eligibility are head-office work: the server refuses them to a Directorate's staff
  { key: 'partners', label: 'Partner Access', icon: ICON.key, group: 'Hospitals & Pharmacies', portals: ['admin'], subtitle: 'Eligibility check and API keys for pharmacy and hospital (HMIS) systems' },
  { key: 'account', label: 'My account', icon: ICON.people, group: 'Account', subtitle: 'Your details, e-mail for password reset, and password' },
];

const PORTAL_NAME: Record<OperationsPortal, string> = { admin: 'Admin Panel', directorate: 'Directorate Portal' };

export function OperationsWorkspace({ session, portal }: { session: AdminSession; portal: OperationsPortal }) {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const section = useAppSelector((s) => s.admin.section);
  const { data: stats } = useGetAdminDashboardQuery(undefined, { pollingInterval: 60000 });
  const badges: Partial<Record<AdminSection, number>> = { registrations: stats?.pending_applications, changes: stats?.pending_change_requests };

  const nav = SECTIONS.filter((s) => !s.portals || s.portals.includes(portal)).map((s) => ({ ...s, badge: badges[s.key] }));
  const current = nav.some((n) => n.key === section) ? section : 'dashboard';
  const links = session.role === 'super_admin' ? [{ label: 'Super admin portal', onClick: () => navigate(PORTAL_ROUTE.super) }] : [];

  return (
    <PortalShell
      portalName={PORTAL_NAME[portal]}
      nav={nav}
      current={current}
      onPick={(key) => dispatch(sectionChanged(key as AdminSection))}
      user={{ name: session.name, detail: session.directorateName || ROLE_LABEL[session.role] }}
      onSignOut={() => dispatch(adminSignedOut())}
      links={links}
    >
      {current === 'dashboard' ? <DashboardView /> : null}
      {current === 'employers' ? <EmployersView /> : null}
      {current === 'workers' ? <WorkersView /> : null}
      {current === 'registrations' ? <RegistrationsSection /> : null}
      {current === 'changes' ? <ChangesSection /> : null}
      {current === 'audits' ? <AuditsView /> : null}
      {current === 'partners' ? <PartnersView /> : null}
      {current === 'account' ? <MyAccountView /> : null}
    </PortalShell>
  );
}

function RegistrationsSection() {
  const dispatch = useAppDispatch();
  const { message, applicationStatus: tab, reviewId } = useAppSelector((s) => s.admin);
  const { data, error, isFetching } = useGetApplicationsQuery(tab, { pollingInterval: 30000, refetchOnFocus: true });
  const closeReview = useCallback(() => dispatch(reviewClosed()), [dispatch]);
  const setMessage = useCallback((msg: string) => dispatch(messageShown(msg)), [dispatch]);

  return (
    <Panel>
      <Alert kind="success" id="ad-ok" message={message} />
      <div id="ad-tabs" className="flex gap-2 flex-wrap mb-4">
        {TABS.map((k) => (
          <button key={k} className={`btn ${k === tab ? '' : 'ghost'} min-h-[40px]`} onClick={() => dispatch(applicationStatusChanged(k))}>
            {TAB_LABEL[k] + ' (' + (data?.counts[k] ?? 0) + ')'}
          </button>
        ))}
      </div>
      <Alert kind="error" message={error ? errorMessage(error) : ''} />
      <div className="overflow-x-auto">
        {data || !isFetching ? <RegistrationsTable tab={tab} rows={data?.items ?? []} onReview={(id) => dispatch(reviewOpened(id))} /> : <p className="text-ink-muted">Loading…</p>}
      </div>
      <ReviewApplicationModal
        applicationId={reviewId}
        onClose={closeReview}
        onChanged={(msg, switchTo) => {
          if (switchTo) dispatch(reviewClosed({ message: msg, switchTo }));
          else if (msg) setMessage(msg);
        }}
      />
    </Panel>
  );
}

function ChangesSection() {
  const dispatch = useAppDispatch();
  const message = useAppSelector((s) => s.admin.message);
  const setMessage = useCallback((msg: string) => dispatch(messageShown(msg)), [dispatch]);
  return (
    <Panel>
      <Alert kind="success" message={message} />
      <ChangeRequestsReview onMessage={setMessage} />
    </Panel>
  );
}
