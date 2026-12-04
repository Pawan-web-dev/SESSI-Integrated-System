/** Super admin: create Directorates, rename them, choose their districts, switch them on or off. */
import { useState } from 'react';
import { Alert } from '@/components/ui/Alert';
import { errorMessage } from '@/services/api/errors';
import type { Directorate } from '@/services/api/types';
import { Badge, BTN, Empty, LINK, Panel, TABLE, TD, TH } from '@/features/admin/components/ui';
import { DirectorateFormModal } from '../components/DirectorateFormModal';
import { useGetDirectoratesQuery } from '../superAdminApi';

export function DirectoratesView() {
  const { data, error, isLoading } = useGetDirectoratesQuery();
  const [editing, setEditing] = useState<Directorate | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [message, setMessage] = useState('');
  const rows = data ?? [];

  const open = (d: Directorate | null) => {
    setEditing(d);
    setFormOpen(true);
    setMessage('');
  };

  return (
    <Panel
      title={`Directorates (${rows.length})`}
      action={
        <button className={BTN} onClick={() => open(null)}>
          + New Directorate
        </button>
      }
    >
      <Alert kind="success" message={message} />
      <Alert kind="error" message={error ? errorMessage(error) : ''} />
      {isLoading ? <p className="text-ink-muted">Loading…</p> : null}
      {!isLoading && !rows.length ? <Empty>No Directorates yet.</Empty> : null}
      {rows.length ? (
        <div className="overflow-x-auto">
          <table className={TABLE}>
            <thead>
              <tr>
                {['Code', 'Directorate', 'Districts', 'Companies', 'Staff', 'Status', ''].map((h) => (
                  <th key={h} className={TH}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((d) => (
                <tr key={d.code}>
                  <td className={TD + ' font-mono'}>{d.code}</td>
                  <td className={TD + ' font-semibold'}>{d.name}</td>
                  <td className={TD + ' text-[13px] max-w-[320px]'}>{d.districts.join(', ') || <span className="text-ink-muted">none yet</span>}</td>
                  <td className={TD}>{d.establishments}</td>
                  <td className={TD}>{d.staff}</td>
                  <td className={TD}>
                    <Badge status={d.active ? 'Active' : 'Inactive'} />
                  </td>
                  <td className={TD}>
                    <button className={LINK} onClick={() => open(d)}>
                      Edit
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      <DirectorateFormModal open={formOpen} directorate={editing} all={rows} onClose={() => setFormOpen(false)} onSaved={setMessage} />
    </Panel>
  );
}
