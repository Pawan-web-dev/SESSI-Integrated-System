/** Create a Directorate, or edit its name, status and districts. A district belongs to one Directorate only. */
import { useEffect, useState } from 'react';
import { Alert } from '@/components/ui/Alert';
import { Modal } from '@/components/ui/Modal';
import { SINDH_DIVISIONS } from '@/features/registration/sindhDivisions';
import { errorMessage } from '@/services/api/errors';
import type { Directorate } from '@/services/api/types';
import { useCreateDirectorateMutation, useUpdateDirectorateMutation } from '../superAdminApi';

interface Props {
  open: boolean;
  /** the Directorate being edited; null = create a new one */
  directorate: Directorate | null;
  /** every Directorate, to show which district is already taken */
  all: Directorate[];
  onClose: () => void;
  onSaved: (message: string) => void;
}

export function DirectorateFormModal({ open, directorate, all, onClose, onSaved }: Props) {
  const editing = directorate !== null;
  const [create, creating] = useCreateDirectorateMutation();
  const [update, updating] = useUpdateDirectorateMutation();
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [active, setActive] = useState(true);
  const [districts, setDistricts] = useState<string[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setCode(directorate?.code ?? '');
    setName(directorate?.name ?? '');
    setActive(directorate?.active ?? true);
    setDistricts(directorate?.districts ?? []);
    setError('');
  }, [open, directorate]);

  /** district -> the other Directorate that serves it */
  const takenBy = new Map<string, Directorate>();
  all.filter((d) => d.code !== directorate?.code).forEach((d) => d.districts.forEach((x) => takenBy.set(x, d)));
  const toggle = (district: string) => setDistricts((list) => (list.includes(district) ? list.filter((x) => x !== district) : [...list, district]));

  const save = async () => {
    if (!editing && !/^\d{3}$/.test(code)) return setError('The code is three digits, for example 105.');
    if (name.trim().length < 3) return setError('Enter the name of the Directorate.');
    try {
      if (editing) {
        await update({ code: directorate.code, name: name.trim(), active, districts }).unwrap();
        onSaved(`${name.trim()} was updated.`);
      } else {
        await create({ code, name: name.trim(), districts }).unwrap();
        onSaved(`${name.trim()} was created. Now create its staff accounts.`);
      }
      onClose();
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  return (
    <Modal open={open} onClose={onClose} labelledBy="dir-t" boxClassName="max-w-[720px] max-h-[92vh] overflow-auto">
      <h1 id="dir-t" className="text-[20px]">
        {editing ? `Edit ${directorate.name}` : 'New Directorate'}
      </h1>
      <Alert kind="error" message={error} />
      <div className="grid gap-3 sm:grid-cols-[120px_1fr]">
        <div className="f">
          <label htmlFor="dir-c">Code</label>
          <input className="inp" id="dir-c" inputMode="numeric" maxLength={3} value={code} disabled={editing} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
          <small className="text-ink-muted">{editing ? 'Part of every EIN: cannot change' : 'First part of every EIN'}</small>
        </div>
        <div className="f">
          <label htmlFor="dir-n">Name</label>
          <input className="inp" id="dir-n" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Karachi East Directorate" />
        </div>
      </div>
      {editing ? (
        <label className="flex items-center gap-2 mt-1 cursor-pointer">
          <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
          Active
          <span className="text-[12px] text-ink-muted">(inactive: its staff cannot sign in and no new registration is assigned to it)</span>
        </label>
      ) : null}

      <h3 className="text-[15px] mt-4 mb-2">Districts served</h3>
      <div className="grid gap-3 sm:grid-cols-2">
        {Object.entries(SINDH_DIVISIONS).map(([division, list]) => (
          <fieldset key={division} className="m-0 p-3 border border-solid border-essi-line rounded-lg">
            <legend className="px-1 text-[13px] font-semibold">{division} Division</legend>
            {list.map((district) => {
              const owner = takenBy.get(district);
              return (
                <label key={district} className={'flex items-center gap-2 py-0.5 text-[14px] ' + (owner ? 'opacity-60' : 'cursor-pointer')}>
                  <input type="checkbox" disabled={!!owner} checked={districts.includes(district)} onChange={() => toggle(district)} />
                  {district}
                  {owner ? <span className="text-[11px] text-ink-muted">({owner.code})</span> : null}
                </label>
              );
            })}
          </fieldset>
        ))}
      </div>
      <p className="text-[12px] text-ink-muted mt-2">A district that already belongs to another Directorate is greyed out: release it there first. Companies already registered keep their Directorate.</p>

      <div className="row justify-end mt-4">
        <button className="btn ghost" onClick={onClose}>
          Cancel
        </button>
        <button className="btn" disabled={creating.isLoading || updating.isLoading} onClick={() => void save()}>
          {creating.isLoading || updating.isLoading ? 'Saving…' : 'Save'}
        </button>
      </div>
    </Modal>
  );
}
