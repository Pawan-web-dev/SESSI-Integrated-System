/** "My account", in every staff portal: who you are, your contact details (where reset codes go) and your password. */
import { useEffect, useState } from 'react';
import { useAppDispatch } from '@/app/hooks';
import { Alert } from '@/components/ui/Alert';
import { useChangeAdminPasswordMutation, useGetAdminProfileQuery, useUpdateAdminProfileMutation } from '@/features/admin/adminApi';
import { Panel } from '@/features/admin/components/ui';
import { adminPasswordChanged } from '@/features/auth/authSlice';
import { errorMessage } from '@/services/api/errors';
import { formatDateTime } from '@/utils/format';
import { ROLE_LABEL } from './roles';

export function MyAccountView() {
  const { data: profile } = useGetAdminProfileQuery();
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Panel title="Your details" className="lg:col-span-2">
        {profile ? (
          <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-2 m-0 text-[14px]">
            <div><dt className="text-[12px] text-ink-muted">Name</dt><dd className="m-0 font-semibold">{profile.name}</dd></div>
            <div><dt className="text-[12px] text-ink-muted">Admin ID</dt><dd className="m-0 font-mono">{profile.username}</dd></div>
            <div><dt className="text-[12px] text-ink-muted">Role</dt><dd className="m-0">{ROLE_LABEL[profile.role] ?? profile.role}</dd></div>
            <div><dt className="text-[12px] text-ink-muted">Directorate</dt><dd className="m-0">{profile.directorate_name ?? 'All Directorates'}</dd></div>
            <div><dt className="text-[12px] text-ink-muted">Last sign-in</dt><dd className="m-0">{profile.last_login_at ? formatDateTime(profile.last_login_at) : '—'}</dd></div>
          </dl>
        ) : (
          <p className="text-ink-muted">Loading…</p>
        )}
      </Panel>
      {profile ? <ContactForm name={profile.name} email={profile.email ?? ''} mobile={profile.mobile ?? ''} /> : null}
      <PasswordForm />
    </div>
  );
}

function ContactForm({ name, email, mobile }: { name: string; email: string; mobile: string }) {
  const [save, { isLoading }] = useUpdateAdminProfileMutation();
  const [form, setForm] = useState({ name, email, mobile });
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');
  useEffect(() => setForm({ name, email, mobile }), [name, email, mobile]);

  const submit = async () => {
    setOk('');
    if (!password) return setError('Enter your current password to confirm.');
    try {
      await save({ current_password: password, full_name: form.name, email: form.email, mobile: form.mobile }).unwrap();
      setPassword('');
      setError('');
      setOk('Your details were saved.');
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  return (
    <Panel title="Contact details">
      <p className="text-[13px] text-ink-muted mt-0">The e-mail address and mobile number are where your password reset code is sent. Keep them up to date.</p>
      <Alert kind="error" message={error} />
      <Alert kind="success" message={ok} />
      <form noValidate onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <div className="f">
          <label htmlFor="ma-n">Full name</label>
          <input className="inp" id="ma-n" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </div>
        <div className="f">
          <label htmlFor="ma-e">E-mail</label>
          <input className="inp" id="ma-e" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
        </div>
        <div className="f">
          <label htmlFor="ma-m">Mobile</label>
          <input className="inp" id="ma-m" value={form.mobile} onChange={(e) => setForm({ ...form, mobile: e.target.value })} placeholder="0300-1234567" />
        </div>
        <div className="f">
          <label htmlFor="ma-p">Current password</label>
          <input className="inp" id="ma-p" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        <button className="btn" type="submit" disabled={isLoading}>
          {isLoading ? 'Saving…' : 'Save details'}
        </button>
      </form>
    </Panel>
  );
}

function PasswordForm() {
  const dispatch = useAppDispatch();
  const [change, { isLoading }] = useChangeAdminPasswordMutation();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');

  const submit = async () => {
    setOk('');
    if (!current || !next) return setError('Enter your current password and the new one.');
    if (next !== again) return setError('The new passwords do not match.');
    try {
      const res = await change({ current_password: current, new_password: next }).unwrap();
      dispatch(adminPasswordChanged(res.access_token));
      setCurrent('');
      setNext('');
      setAgain('');
      setError('');
      setOk('Password changed. Any other place you were signed in has been signed out.');
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  return (
    <Panel title="Change password">
      <Alert kind="error" message={error} />
      <Alert kind="success" message={ok} />
      <form noValidate onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <div className="f">
          <label htmlFor="cp-c">Current password</label>
          <input className="inp" id="cp-c" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />
        </div>
        <div className="f">
          <label htmlFor="cp-n">New password</label>
          <input className="inp" id="cp-n" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />
          <small className="text-ink-muted">At least 8 characters, one capital letter and one number.</small>
        </div>
        <div className="f">
          <label htmlFor="cp-a">New password again</label>
          <input className="inp" id="cp-a" type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} />
        </div>
        <button className="btn" type="submit" disabled={isLoading}>
          {isLoading ? 'Saving…' : 'Change password'}
        </button>
      </form>
    </Panel>
  );
}
