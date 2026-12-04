/** Directorate portal (#/directorate): a Directorate's staff. They see only the establishments of their own Directorate. */
import { PortalGate } from '@/features/portal/PortalGate';
import { OperationsWorkspace } from './OperationsWorkspace';

export function DirectoratePage() {
  return (
    <PortalGate portal="directorate" title="Directorate Portal" signInHint="Directorate staff sign in here with the account the super admin gave you.">
      {(session) => <OperationsWorkspace session={session} portal="directorate" />}
    </PortalGate>
  );
}
