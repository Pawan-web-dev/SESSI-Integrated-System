import { useState } from 'react';
import { useAppDispatch } from '@/app/hooks';
import { Alert } from '@/components/ui/Alert';
import { adminSignedIn } from '@/features/auth/authSlice';
import { ForgotPasswordCard } from '@/features/portal/ForgotPasswordCard';
import { errorMessage } from '@/services/api/errors';
import { useAdminLoginMutation } from '../adminApi';

/** Staff sign-in, shared by every portal. The first super admin is created on the server with `python -m app.create_admin`; the rest by the super admin. */
export function AdminSignInCard({ hint = 'ESSI staff sign in here.' }: { hint?: string }) {
  const dispatch = useAppDispatch();
  const [adminLogin, { isLoading }] = useAdminLoginMutation();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [forgot, setForgot] = useState(false);
  const [notice, setNotice] = useState('');

  const signIn = async () => {
    if (!username.trim() || !password) return setError('Enter your admin ID and password.');
    try {
      const res = await adminLogin({ username: username.trim(), password }).unwrap();
      dispatch(adminSignedIn({
        token: res.access_token, name: res.name, role: res.role || 'officer', directorateCode: res.directorate_code ?? null,
        directorateName: res.directorate_name ?? null, mustChangePassword: !!res.must_change_password,
      }));
    } catch (err) {
      setError(errorMessage(err));
      setPassword('');
    }
  };

  if (forgot) {
    return (
      <ForgotPasswordCard
        onBack={(message) => {
          setForgot(false);
          setError('');
          setNotice(message ?? '');
        }}
      />
    );
  }

  return (
    <div className="card max-w-[480px] -mt-2.5 mx-auto mb-0" id="ad-login">
      <h1>Staff sign in</h1>
      <p className="sub">{hint}</p>
      <Alert kind="success" message={notice} />
      <Alert kind="error" id="ad-err" message={error} />
      <form
        id="ad-form"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void signIn();
        }}
      >
        <div className="f">
          <label htmlFor="ad-u">Admin ID</label>
          <input className="inp" id="ad-u" autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} />
        </div>
        <div className="f">
          <label htmlFor="ad-p">Password</label>
          <input className="inp" id="ad-p" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        <button className="btn full" id="ad-go" type="submit" disabled={isLoading}>
          {isLoading ? 'Signing in…' : 'Sign in'}
        </button>
        <p className="mt-3 mb-0 text-center">
          <button type="button" className="link" id="ad-forgot-link" onClick={() => setForgot(true)}>
            Forgot password?
          </button>
        </p>
      </form>
    </div>
  );
}
