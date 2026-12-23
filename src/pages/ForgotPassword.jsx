import { useRef, useState } from 'react';
import { Link } from 'react-router';
import usePageTitle from './usePageTitle.js';
import { supabase } from '../lib/supabase.js';
import Turnstile, { TURNSTILE_ON } from '../components/Turnstile/Turnstile.jsx';

export default function ForgotPassword() {
  usePageTitle('Forgot Password | Club Impz');
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [captcha, setCaptcha] = useState(null);
  const turnstileRef = useRef(null);

  const submit = async event => {
    event.preventDefault();
    setError('');
    setBusy(true);
    const { error: resetError } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/reset-password`,
      captchaToken: captcha ?? undefined,
    });
    setBusy(false);
    turnstileRef.current?.reset(); // each bot-check token works only once
    if (resetError?.code === 'captcha_failed') return setError('Please complete the bot check again, then try once more.');
    setSent(true); // otherwise the same answer whether or not the email has an account
  };

  return (
    <div className="form-page">
      <h1>Forgot Password</h1>
      {sent ? (
        <p className="form__message form__message--success" role="status">
          If that email belongs to an account, we have sent a link to reset the password. Check your inbox.
        </p>
      ) : (
        <form className="form" onSubmit={submit}>
          <p className="form__hint">Enter the email you signed up with and we will send you a reset link.</p>
          <div className="form__field">
            <label className="form__label" htmlFor="fp-email">Email</label>
            <input id="fp-email" type="email" autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)} />
          </div>
          <Turnstile ref={turnstileRef} onToken={setCaptcha} />
          {error && <p className="form__message form__message--error" role="alert">{error}</p>}
          <button type="submit" className="form__button" disabled={busy || !email || (TURNSTILE_ON && !captcha)}>
            {busy ? 'Sending…' : 'Send reset link'}
          </button>
        </form>
      )}
      <p className="form__links"><Link to="/login">Back to log in</Link></p>
    </div>
  );
}
