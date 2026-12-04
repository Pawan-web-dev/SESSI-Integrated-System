/** Super admin dashboard: the whole system at a glance, then one line per Directorate. */
import { Alert } from '@/components/ui/Alert';
import { errorMessage } from '@/services/api/errors';
import { ICON, Badge, Panel, StatCard, TABLE, TD, TH } from '@/features/admin/components/ui';
import { useGetSuperOverviewQuery } from '../superAdminApi';

const n = (v: number) => v.toLocaleString('en-PK');

export function OverviewView({ onOpen }: { onOpen: (section: 'directorates' | 'staff' | 'partners') => void }) {
  const { data, error, isLoading } = useGetSuperOverviewQuery(undefined, { pollingInterval: 60000 });
  if (error) return <Alert kind="error" message={errorMessage(error)} />;
  if (isLoading || !data) return <p className="text-ink-muted">Loading…</p>;
  return (
    <div className="flex flex-col gap-5">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <StatCard label="Directorates" value={n(data.directorates)} hint={`${n(data.active_directorates)} active`} icon={ICON.building} onClick={() => onOpen('directorates')} />
        <StatCard label="Staff accounts" value={n(data.staff_accounts)} hint="active sign-ins" icon={ICON.people} tone="blue" onClick={() => onOpen('staff')} />
        <StatCard label="Partner API keys" value={n(data.partner_keys_active)} hint="pharmacy and hospital systems" icon={ICON.key} tone="purple" onClick={() => onOpen('partners')} />
        <StatCard label="Establishments" value={n(data.establishments)} hint="all Directorates" icon={ICON.building} tone="teal" />
        <StatCard label="Waiting for review" value={n(data.pending_applications)} hint="pending registrations" icon={ICON.clock} tone="amber" />
        <StatCard label="Employees" value={n(data.employees)} hint="all Directorates" icon={ICON.family} />
      </div>
      <Panel title="Directorates">
        <div className="overflow-x-auto">
          <table className={TABLE}>
            <thead>
              <tr>
                {['Code', 'Directorate', 'Establishments', 'Waiting for review', 'Employees', 'Staff', 'Status'].map((h) => (
                  <th key={h} className={TH}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.per_directorate.map((d) => (
                <tr key={d.code}>
                  <td className={TD + ' font-mono'}>{d.code}</td>
                  <td className={TD + ' font-semibold'}>{d.name}</td>
                  <td className={TD}>{n(d.establishments)}</td>
                  <td className={TD}>{n(d.pending_applications)}</td>
                  <td className={TD}>{n(d.employees)}</td>
                  <td className={TD}>{n(d.staff)}</td>
                  <td className={TD}>
                    <Badge status={d.active ? 'Active' : 'Inactive'} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}
