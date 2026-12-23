import { useState } from 'react';
import { Link } from 'react-router';
import usePageTitle from './usePageTitle.js';
import { supabase, openedFromResetLink } from '../lib/supabase.js';
import { useAuth } from '../lib/AuthContext.jsx';

// The emailed reset link signs the player in for a moment so they can choose a new password.
// Only a visit that came from that link may set a password here; being logged in is not enough.
export default function ResetPassword() {
  usePageTitle('Set New Password | Club Impz');
  const { session, loading } = useAuth();
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = async event => {
    event.preventDefault();
    setError('');
    if (password.length < 10) return setError('Passwords need at least 10 characters.');
    setBusy(true);
    const { error: updateError } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (updateError) {
      return setError(updateError.code === 'same_password'
        ? 'Please choose a password you have not used here before.'
        : 'We could not change your password. Please request a new link.');
    }
    setDone(true);
  };

  if (loading) return null;

  return (
    <div className="form-page">
      <h1>Set New Password</h1>
      {done ? (
        <p className="form__message form__message--success" role="status">
          Your password has been changed. <Link to="/profile">Go to My Profile</Link>
        </p>
      ) : !session || !openedFromResetLink ? (
        <p className="form__message form__message--error" role="alert">
          This reset link has expired or was already used. <Link to="/forgot-password">Request a new one</Link>
        </p>
      ) : (
        <form className="form" onSubmit={submit}>
          <div className="form__field">
            <label className="form__label" htmlFor="rp-password">New password</label>
            <input id="rp-password" type="password" autoComplete="new-password" required minLength={10}
              value={password} onChange={e => setPassword(e.target.value)} aria-describedby="rp-hint" />
            <p className="form__hint" id="rp-hint">At least 10 characters.</p>
          </div>
          {error && <p className="form__message form__message--error" role="alert">{error}</p>}
          <button type="submit" className="form__button" disabled={busy || !password}>
            {busy ? 'Saving…' : 'Save new password'}
          </button>
        </form>
      )}
    </div>
  );
}
