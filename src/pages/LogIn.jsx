import { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import usePageTitle from './usePageTitle.js';
import { supabase } from '../lib/supabase.js';
import Turnstile, { TURNSTILE_ON } from '../components/Turnstile/Turnstile.jsx';

export default function LogIn() {
  usePageTitle('Log In | Club Impz');
  const navigate = useNavigate();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [captcha, setCaptcha] = useState(null);
  const turnstileRef = useRef(null);

  const submit = async event => {
    event.preventDefault();
    setError('');
    setBusy(true);
    // The server function finds the email for this username; the browser never sees it.
    const { data, error: callError } = await supabase.functions.invoke('login', {
      body: { username, password, captchaToken: captcha ?? undefined },
    });
    turnstileRef.current?.reset(); // each bot-check token works only once
    if (callError) {
      const message = await callError.context?.json?.().then(b => b.error).catch(() => null);
      setBusy(false);
      return setError(message || 'Something went wrong. Please try again.');
    }
    const { error: sessionError } = await supabase.auth.setSession(data);
    setBusy(false);
    if (sessionError) return setError('Something went wrong. Please try again.');
    navigate('/');
  };

  return (
    <div className="form-page">
      <h1>Log In</h1>
      <form className="form" onSubmit={submit}>
        <div className="form__field">
          <label className="form__label" htmlFor="li-username">Username</label>
          <input id="li-username" type="text" autoComplete="username" required maxLength={20}
            value={username} onChange={e => setUsername(e.target.value)} />
        </div>
        <div className="form__field">
          <label className="form__label" htmlFor="li-password">Password</label>
          <input id="li-password" type="password" autoComplete="current-password" required
            value={password} onChange={e => setPassword(e.target.value)} />
        </div>
        <Turnstile ref={turnstileRef} onToken={setCaptcha} />
        {error && <p className="form__message form__message--error" role="alert">{error}</p>}
        <button type="submit" className="form__button" disabled={busy || !username || !password || (TURNSTILE_ON && !captcha)}>
          {busy ? 'Logging in…' : 'Log In'}
        </button>
      </form>
      <p className="form__links">
        <Link to="/forgot-password">Forgot password?</Link>
        <Link to="/signup">Make an account</Link>
      </p>
    </div>
  );
}
