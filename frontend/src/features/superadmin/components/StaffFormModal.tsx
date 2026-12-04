/** Create a staff account (role, and Directorate for Directorate staff) or edit one's name and Directorate. */
import { useEffect, useState } from 'react';
import { Alert } from '@/components/ui/Alert';
import { Modal } from '@/components/ui/Modal';
import { errorMessage } from '@/services/api/errors';
import type { Directorate, StaffAccount, StaffInput, StaffIssued } from '@/services/api/types';
import { useCreateStaffMutation, useUpdateStaffMutation } from '../superAdminApi';

const ROLES: [StaffInput['role'], string][] = [
  ['directorate', 'Directorate staff (sees one Directorate)'],
  ['admin', 'Head office admin (sees every Directorate)'],
  ['officer', 'Head office officer (like admin, no partner keys)'],
];

interface Props {
  open: boolean;
  /** the account being edited; null = create */
  account: StaffAccount | null;
  directorates: Directorate[];
  onClose: () => void;
  onCreated: (issued: StaffIssued) => void;
  onUpdated: (message: string) => void;
}

export function StaffFormModal({ open, account, directorates, onClose, onCreated, onUpdated }: Props) {
  const editing = account !== null;
  const [create, creating] = useCreateStaffMutation();
  const [update, updating] = useUpdateStaffMutation();
  const [username, setUsername] = useState('');
  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState<StaffInput['role']>('directorate');
  const [directorate, setDirectorate] = useState('');
  const [email, setEmail] = useState('');
  const [mobile, setMobile] = useState('');
  const [error, setError] = useState('');
  const choices = directorates.filter((d) => d.active || d.code === account?.directorate_code);

  useEffect(() => {
    if (!open) return;
    setUsername(account?.username ?? '');
    setFullName(account?.full_name ?? '');
    setRole((account?.role as StaffInput['role']) ?? 'directorate');
    setDirectorate(account?.directorate_code ?? '');
    setEmail(account?.email ?? '');
    setMobile(account?.mobile ?? '');
    setError('');
  }, [open, account]);

  const needsDirectorate = role === 'directorate';

  const save = async () => {
    if (fullName.trim().length < 2) return setError('Enter the full name.');
    if (!editing && !/^[a-z0-9._-]{3,60}$/.test(username)) return setError('Username: 3 or more lower-case letters, digits, dot, dash or underscore.');
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) return setError('Enter the e-mail address of this person: password reset codes are sent there.');
    if (needsDirectorate && !directorate) return setError('Choose the Directorate this account belongs to.');
    try {
      if (editing) {
        await update({
          id: account.id, full_name: fullName.trim(), email: email.trim(), mobile: mobile.trim(),
          ...(needsDirectorate && directorate !== account.directorate_code ? { directorate_code: directorate } : {}),
        }).unwrap();
        onUpdated(`${fullName.trim()} was updated.`);
      } else {
        onCreated(await create({ username, full_name: fullName.trim(), role, directorate_code: needsDirectorate ? directorate : null, email: email.trim(), mobile: mobile.trim() || null }).unwrap());
      }
      onClose();
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  return (
    <Modal open={open} onClose={onClose} labelledBy="st-t" boxClassName="max-w-[560px]">
      <h1 id="st-t" className="text-[20px]">
        {editing ? `Edit ${account.full_name}` : 'New staff account'}
      </h1>
      <Alert kind="error" message={error} />
      <div className="f">
        <label htmlFor="st-n">Full name</label>
        <input className="inp" id="st-n" value={fullName} onChange={(e) => setFullName(e.target.value)} />
      </div>
      <div className="f">
        <label htmlFor="st-u">Username</label>
        <input className="inp" id="st-u" value={username} disabled={editing} autoCapitalize="none" onChange={(e) => setUsername(e.target.value.toLowerCase())} placeholder="e.g. karachi.east1" />
      </div>
      <div className="f">
        <label htmlFor="st-e">E-mail</label>
        <input className="inp" id="st-e" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@sessi.gov.pk" />
        <small className="text-ink-muted">The "forgot password" code is sent here.</small>
      </div>
      <div className="f">
        <label htmlFor="st-m">Mobile (optional)</label>
        <input className="inp" id="st-m" value={mobile} onChange={(e) => setMobile(e.target.value)} placeholder="0300-1234567" />
      </div>
      <div className="f">
        <label htmlFor="st-r">Role</label>
        <select className="inp" id="st-r" value={role} disabled={editing} onChange={(e) => setRole(e.target.value as StaffInput['role'])}>
          {ROLES.map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
      </div>
      {needsDirectorate ? (
        <div className="f">
          <label htmlFor="st-d">Directorate</label>
          <select className="inp" id="st-d" value={directorate} onChange={(e) => setDirectorate(e.target.value)}>
            <option value="">Choose…</option>
            {choices.map((d) => (
              <option key={d.code} value={d.code}>
                {d.code} · {d.name}
              </option>
            ))}
          </select>
        </div>
      ) : null}
      {!editing ? <p className="text-[13px] text-ink-muted">A temporary password is created for you to hand over. The person chooses their own password at the first sign-in.</p> : null}
      <div className="row justify-end mt-2">
        <button className="btn ghost" onClick={onClose}>
          Cancel
        </button>
        <button className="btn" disabled={creating.isLoading || updating.isLoading} onClick={() => void save()}>
          {creating.isLoading || updating.isLoading ? 'Saving…' : editing ? 'Save' : 'Create account'}
        </button>
      </div>
    </Modal>
  );
}
