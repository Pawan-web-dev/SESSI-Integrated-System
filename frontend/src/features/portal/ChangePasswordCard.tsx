/** Shown instead of a portal when the super admin issued (or reset) the account: the person must choose their own password first. */
import { useState } from 'react';
import { useAppDispatch } from '@/app/hooks';
import { Alert } from '@/components/ui/Alert';
import { useChangeAdminPasswordMutation } from '@/features/admin/adminApi';
import { adminPasswordChanged, adminSignedOut } from '@/features/auth/authSlice';
import { errorMessage } from '@/services/api/errors';

export function ChangePasswordCard() {
  const dispatch = useAppDispatch();
  const [change, { isLoading }] = useChangeAdminPasswordMutation();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [error, setError] = useState('');

  const save = async () => {
    if (!current || !next) return setError('Enter the temporary password and your new password.');
    if (next !== again) return setError('The new passwords do not match.');
    try {
      const res = await change({ current_password: current, new_password: next }).unwrap();
      dispatch(adminPasswordChanged(res.access_token));
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <div className="card max-w-[480px] mx-auto" id="pw-card">
      <h1>Choose your password</h1>
      <p className="sub">This is your first sign-in (or your password was reset). Enter the temporary password you were given, then choose your own.</p>
      <Alert kind="error" message={error} />
      <form noValidate onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <div className="f">
          <label htmlFor="pw-c">Temporary password</label>
          <input className="inp" id="pw-c" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />
        </div>
        <div className="f">
          <label htmlFor="pw-n">New password</label>
          <input className="inp" id="pw-n" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />
          <small className="text-ink-muted">At least 8 characters, one capital letter and one number.</small>
        </div>
        <div className="f">
          <label htmlFor="pw-a">New password again</label>
          <input className="inp" id="pw-a" type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} />
        </div>
        <div className="row justify-end">
          <button type="button" className="btn ghost" onClick={() => dispatch(adminSignedOut())}>
            Log out
          </button>
          <button className="btn" type="submit" disabled={isLoading}>
            {isLoading ? 'Saving…' : 'Save password'}
          </button>
        </div>
      </form>
    </div>
  );
}
