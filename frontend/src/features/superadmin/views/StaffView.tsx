/** Super admin: create the accounts that sign in to the portals, reset passwords, switch accounts on or off. */
import { useState } from 'react';
import { Alert } from '@/components/ui/Alert';
import { ROLE_LABEL } from '@/features/portal/roles';
import { errorMessage } from '@/services/api/errors';
import type { StaffAccount, StaffIssued } from '@/services/api/types';
import { formatDate, formatDateTime } from '@/utils/format';
import { Badge, BTN, Empty, FilterSelect, LINK, Panel, SearchBox, TABLE, TD, TH } from '@/features/admin/components/ui';
import { StaffFormModal } from '../components/StaffFormModal';
import { TemporaryPasswordNotice } from '../components/TemporaryPasswordNotice';
import { useGetDirectoratesQuery, useGetStaffQuery, useResetStaffPasswordMutation, useUnlockStaffMutation, useUpdateStaffMutation } from '../superAdminApi';

export function StaffView() {
  const { data, error, isLoading } = useGetStaffQuery();
  const { data: directorates = [] } = useGetDirectoratesQuery();
  const [update] = useUpdateStaffMutation();
  const [reset] = useResetStaffPasswordMutation();
  const [unlock] = useUnlockStaffMutation();
  const [q, setQ] = useState('');
  const [role, setRole] = useState('');
  const [editing, setEditing] = useState<StaffAccount | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [issued, setIssued] = useState<StaffIssued | null>(null);
  const [message, setMessage] = useState('');
  const [problem, setProblem] = useState('');

  const rows = (data ?? []).filter((s) => (!role || s.role === role) && (!q.trim() || `${s.full_name} ${s.username} ${s.directorate_name ?? ''}`.toLowerCase().includes(q.trim().toLowerCase())));

  const run = async (work: () => Promise<void>) => {
    setProblem('');
    setMessage('');
    try {
      await work();
    } catch (e) {
      setProblem(errorMessage(e));
    }
  };
  const toggleActive = (s: StaffAccount) => run(async () => {
    await update({ id: s.id, active: !s.active }).unwrap();
    setMessage(`${s.full_name} was ${s.active ? 'deactivated' : 'activated'}.`);
  });
  const unlockAccount = (s: StaffAccount) => run(async () => {
    await unlock(s.id).unwrap();
    setMessage(`${s.full_name} can sign in again.`);
  });
  const resetPassword = (s: StaffAccount) => {
    if (!window.confirm(`Reset the password of ${s.full_name}? Their current password stops working at once.`)) return;
    void run(async () => setIssued(await reset(s.id).unwrap()));
  };

  return (
    <Panel
      title={`Staff accounts (${rows.length})`}
      action={
        <button className={BTN} onClick={() => { setEditing(null); setFormOpen(true); }}>
          + New account
        </button>
      }
    >
      {issued ? <TemporaryPasswordNotice issued={issued} onDismiss={() => setIssued(null)} /> : null}
      <Alert kind="success" message={message} />
      <Alert kind="error" message={problem || (error ? errorMessage(error) : '')} />
      <div className="flex flex-wrap gap-3 mb-4">
        <SearchBox value={q} onChange={setQ} placeholder="Search name, username or Directorate" />
        <FilterSelect label="Role" value={role} onChange={setRole} options={[['', 'All roles'], ['directorate', 'Directorate staff'], ['admin', 'Head office admin'], ['officer', 'Head office officer'], ['super_admin', 'Super admin']]} />
      </div>
      {isLoading ? <p className="text-ink-muted">Loading…</p> : null}
      {!isLoading && !rows.length ? <Empty>No accounts match.</Empty> : null}
      {rows.length ? (
        <div className="overflow-x-auto">
          <table className={TABLE}>
            <thead>
              <tr>
                {['Name', 'Username / e-mail', 'Role', 'Directorate', 'Last sign-in', 'Status', ''].map((h) => (
                  <th key={h} className={TH}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((s) => (
                <tr key={s.id}>
                  <td className={TD + ' font-semibold'}>{s.full_name}</td>
                  <td className={TD + ' text-[13px]'}>
                    <span className="font-mono">{s.username}</span>
                    <div className="text-ink-muted">{s.email ?? 'no e-mail: cannot reset by itself'}</div>
                  </td>
                  <td className={TD}>{ROLE_LABEL[s.role] ?? s.role}</td>
                  <td className={TD}>{s.directorate_name ? `${s.directorate_code} · ${s.directorate_name}` : '—'}</td>
                  <td className={TD + ' whitespace-nowrap text-[13px]'}>{s.last_login_at ? formatDateTime(s.last_login_at) : 'never'}</td>
                  <td className={TD}>
                    <Badge status={s.active ? 'Active' : 'Inactive'} />
                    {s.locked ? <div className="text-[11px] text-danger">locked: too many wrong passwords</div> : null}
                    {s.must_change_password ? <div className="text-[11px] text-ink-muted">has not chosen a password yet</div> : null}
                  </td>
                  <td className={TD + ' whitespace-nowrap'}>
                    {s.role === 'super_admin' ? (
                      <span className="text-[12px] text-ink-muted">managed from the server</span>
                    ) : (
                      <span className="inline-flex gap-3">
                        <button className={LINK} onClick={() => { setEditing(s); setFormOpen(true); }}>
                          Edit
                        </button>
                        {s.locked ? (
                          <button className={LINK} onClick={() => void unlockAccount(s)}>
                            Unlock
                          </button>
                        ) : null}
                        <button className={LINK} onClick={() => resetPassword(s)}>
                          Reset password
                        </button>
                        <button className={LINK} onClick={() => void toggleActive(s)}>
                          {s.active ? 'Deactivate' : 'Activate'}
                        </button>
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      <StaffFormModal
        open={formOpen}
        account={editing}
        directorates={directorates}
        onClose={() => setFormOpen(false)}
        onCreated={(i) => { setIssued(i); setMessage(''); }}
        onUpdated={setMessage}
      />
    </Panel>
  );
}
