import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { DocumentViewer } from '@/components/shared/DocumentViewer';
import { GlobalLoader, PageLoader } from '@/components/ui/GlobalLoader';
import { LoginPage } from '@/features/auth/pages/LoginPage';
import { useAppSelector } from './hooks';
import { ROUTES } from './routes';

// Larger pages are loaded on demand so the login page opens quickly.
const RegisterPage = lazy(() => import('@/features/registration/pages/RegisterPage').then((m) => ({ default: m.RegisterPage })));
const CorrectionPage = lazy(() => import('@/features/registration/pages/CorrectionPage').then((m) => ({ default: m.CorrectionPage })));
const ApplicationSubmittedPage = lazy(() => import('@/features/registration/pages/ApplicationSubmittedPage').then((m) => ({ default: m.ApplicationSubmittedPage })));
const InboxPage = lazy(() => import('@/features/inbox/pages/InboxPage').then((m) => ({ default: m.InboxPage })));
const AdminPage = lazy(() => import('@/features/admin/pages/AdminPage').then((m) => ({ default: m.AdminPage })));
const DirectoratePage = lazy(() => import('@/features/admin/pages/DirectoratePage').then((m) => ({ default: m.DirectoratePage })));
const SuperAdminPage = lazy(() => import('@/features/superadmin/pages/SuperAdminPage').then((m) => ({ default: m.SuperAdminPage })));
const DashboardPage = lazy(() => import('@/features/dashboard/pages/DashboardPage').then((m) => ({ default: m.DashboardPage })));

/** Application routes. A signed-in employer opening "/" goes straight to the dashboard. */
export default function App() {
  const signedIn = useAppSelector((s) => !!s.auth.employer);
  return (
    <Suspense fallback={<PageLoader />}>
      <Routes>
        <Route path={ROUTES.home} element={signedIn ? <Navigate to={ROUTES.dashboard} replace /> : <LoginPage />} />
        <Route path={ROUTES.login} element={<LoginPage />} />
        <Route path={ROUTES.register} element={<RegisterPage />} />
        <Route path={ROUTES.applicationSubmitted} element={<ApplicationSubmittedPage />} />
        <Route path={ROUTES.correct} element={<CorrectionPage />} />
        <Route path={ROUTES.inbox} element={<InboxPage />} />
        <Route path={ROUTES.admin} element={<AdminPage />} />
        <Route path={ROUTES.directorate} element={<DirectoratePage />} />
        <Route path={ROUTES.superAdmin} element={<SuperAdminPage />} />
        <Route path={ROUTES.dashboard} element={<DashboardPage />} />
        <Route path="*" element={<Navigate to={ROUTES.login} replace />} />
      </Routes>
      {/* uploaded documents open here, over any page */}
      <DocumentViewer />
      {/* shows while anything is loading or saving: every API call, page downloads and useGlobalLoader tasks */}
      <GlobalLoader />
    </Suspense>
  );
}
