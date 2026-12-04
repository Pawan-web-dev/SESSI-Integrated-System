/** Admin portal (#/admin): head office. Works with the data of every Directorate. */
import { PortalGate } from '@/features/portal/PortalGate';
import { OperationsWorkspace } from './OperationsWorkspace';

export function AdminPage() {
  return (
    <PortalGate portal="admin" title="Admin Panel" signInHint="ESSI head office staff sign in here.">
      {(session) => <OperationsWorkspace session={session} portal="admin" />}
    </PortalGate>
  );
}
