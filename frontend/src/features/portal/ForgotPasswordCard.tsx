/** Forgot password, for every staff portal: username -> code sent to the account's e-mail / mobile -> new password. */
import { useState } from 'react';
import { Alert } from '@/components/ui/Alert';
import { useConfirmAdminPasswordResetMutation, useRequestAdminPasswordResetMutation } from '@/features/admin/adminApi';
import { errorMessage } from '@/services/api/errors';

export function ForgotPasswordCard({ onBack }: { onBack: (message?: string) => void }) {
  const [request, requesting] = useRequestAdminPasswordResetMutation();
  const [confirm, confirming] = useConfirmAdminPasswordResetMutation();
  const [username, setUsername] = useState('');
  const [sent, setSent] = useState('');
  const [code, setCode] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [error, setError] = useState('');

  const sendCode = async () => {
    if (!username.trim()) return setError('Enter your admin ID.');
    try {
      setSent((await request({ username: username.trim() }).unwrap()).message);
      setError('');
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  const save = async () => {
    if (!/^\d{6}$/.test(code.trim())) return setError('Enter the 6-digit code.');
    if (next !== again) return setError('The new passwords do not match.');
    try {
      await confirm({ username: username.trim(), code: code.trim(), new_password: next }).unwrap();
      onBack('Password changed. Sign in with your new password.');
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  return (
    <div className="card max-w-[480px] -mt-2.5 mx-auto mb-0" id="ad-forgot">
      <h1>Forgot password</h1>
      <p className="sub">We send a 6-digit code to the e-mail address and mobile number on your account. If nothing arrives, ask the super admin to reset your password.</p>
      <Alert kind="error" message={error} />
      <Alert kind="success" message={sent} />
      <div className="f">
        <label htmlFor="fp-u">Admin ID</label>
        <input className="inp" id="fp-u" autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} />
      </div>
      {sent ? (
        <>
          <div className="f">
            <label htmlFor="fp-c">Code</label>
            <input className="inp" id="fp-c" inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value)} />
          </div>
          <div className="f">
            <label htmlFor="fp-n">New password</label>
            <input className="inp" id="fp-n" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />
            <small className="text-ink-muted">At least 8 characters, one capital letter and one number.</small>
          </div>
          <div className="f">
            <label htmlFor="fp-a">New password again</label>
            <input className="inp" id="fp-a" type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} />
          </div>
        </>
      ) : null}
      <div className="row justify-end">
        <button type="button" className="btn ghost" onClick={() => onBack()}>
          Back to sign in
        </button>
        {sent ? (
          <>
            <button type="button" className="btn ghost" disabled={requesting.isLoading} onClick={() => void sendCode()}>
              Send a new code
            </button>
            <button type="button" className="btn" disabled={confirming.isLoading} onClick={() => void save()}>
              {confirming.isLoading ? 'Saving…' : 'Save password'}
            </button>
          </>
        ) : (
          <button type="button" className="btn" disabled={requesting.isLoading} onClick={() => void sendCode()}>
            {requesting.isLoading ? 'Sending…' : 'Send code'}
          </button>
        )}
      </div>
    </div>
  );
}
