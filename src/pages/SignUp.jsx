import { useRef, useState } from 'react';
import { Link } from 'react-router';
import usePageTitle from './usePageTitle.js';
import { supabase } from '../lib/supabase.js';
import { TERMS_VERSION } from '../lib/terms.js';
import { COUNTRIES } from '../lib/countries.js';
import Turnstile, { TURNSTILE_ON } from '../components/Turnstile/Turnstile.jsx';

const USERNAME = /^[A-Za-z0-9_]{3,20}$/;
const EMPTY = { username: '', email: '', password: '', age: '', country: '', news: false, terms: false };

export default function SignUp() {
  usePageTitle('Sign Up | Club Impz');
  const [form, setForm] = useState(EMPTY);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [captcha, setCaptcha] = useState(null);
  const turnstileRef = useRef(null);
  const set = field => event => {
    const value = event.target.type === 'checkbox' ? event.target.checked : event.target.value;
    // Choosing "Under 13" also wipes everything typed so far.
    setForm(f => (field === 'age' && value === 'under_13' ? { ...EMPTY, age: value } : { ...f, [field]: value }));
  };
  const underThirteen = form.age === 'under_13';

  const submit = async event => {
    event.preventDefault();
    setError('');
    if (underThirteen) return; // nothing is sent for under 13s
    if (!USERNAME.test(form.username)) return setError('Usernames are 3 to 20 letters, numbers or underscores.');
    if (form.password.length < 10) return setError('Passwords need at least 10 characters.');

    setBusy(true);
    const { data: free, error: checkError } = await supabase.rpc('is_username_available', { p_username: form.username });
    if (checkError) {
      setBusy(false);
      return setError('Something went wrong. Please try again.');
    }
    if (!free) {
      setBusy(false);
      return setError('That username is taken. Please choose another.');
    }

    // The database checks age, terms and username again, so skipping this page changes nothing.
    const { error: signUpError } = await supabase.auth.signUp({
      email: form.email.trim(),
      password: form.password,
      options: {
        captchaToken: captcha ?? undefined,
        emailRedirectTo: `${window.location.origin}/profile`,
        data: {
          username: form.username,
          age_group: form.age,
          country: form.country,
          news_opt_in: form.news,
          terms_accepted: form.terms,
          terms_version: TERMS_VERSION,
        },
      },
    });
    setBusy(false);
    turnstileRef.current?.reset(); // each bot-check token works only once
    if (signUpError) {
      if (signUpError.code === 'captcha_failed') return setError('Please complete the bot check again, then try once more.');
      if (signUpError.code === 'weak_password') return setError('Please choose a stronger password (at least 10 characters).');
      if (signUpError.code === 'over_email_send_rate_limit') return setError('Too many sign-ups right now. Please try again in a while.');
      return setError('We could not create your account. Please check your details and try again.');
    }
    // Same message whether or not the email already had an account.
    setDone(true);
  };

  if (done) {
    return (
      <div className="form-page">
        <h1>Check your email</h1>
        <p className="form__message form__message--success" role="status">
          We have sent you a link to confirm your email address. Open it to finish signing up, then log in.
        </p>
      </div>
    );
  }

  return (
    <div className="form-page">
      <h1>Sign Up</h1>
      <form className="form" onSubmit={submit} noValidate>
        <div className="form__field">
          <label className="form__label" htmlFor="su-username">Username</label>
          <input id="su-username" type="text" autoComplete="username" required maxLength={20}
            value={form.username} onChange={set('username')} aria-describedby="su-username-hint" />
          <p className="form__hint" id="su-username-hint">3 to 20 letters, numbers or underscores.</p>
        </div>

        <div className="form__field">
          <label className="form__label" htmlFor="su-email">Email</label>
          <input id="su-email" type="email" autoComplete="email" required value={form.email} onChange={set('email')} />
        </div>

        <div className="form__field">
          <label className="form__label" htmlFor="su-password">Password</label>
          <input id="su-password" type="password" autoComplete="new-password" required minLength={10}
            value={form.password} onChange={set('password')} aria-describedby="su-password-hint" />
          <p className="form__hint" id="su-password-hint">At least 10 characters.</p>
        </div>

        <div className="form__field">
          <label className="form__label" htmlFor="su-age">Age</label>
          <select id="su-age" required value={form.age} onChange={set('age')}>
            <option value="" disabled>Choose your age group</option>
            <option value="under_13">Under 13</option>
            <option value="13_17">13 to 17</option>
            <option value="18_plus">18 or over</option>
          </select>
        </div>

        {underThirteen && (
          <p className="form__message" role="status">
            Sorry, you need to be 13 or older to make a Club Impz account. Thanks for your interest, and we
            hope to see you when you are older. Nothing you typed has been saved.
          </p>
        )}

        {!underThirteen && (
          <>
            <div className="form__field">
              <label className="form__label" htmlFor="su-country">Country (optional)</label>
              <select id="su-country" value={form.country} onChange={set('country')}>
                <option value="">Prefer not to say</option>
                {COUNTRIES.map(c => <option key={c.code} value={c.code}>{c.name}</option>)}
              </select>
              <p className="form__hint">Shown next to your username on the Members page if you are 18 or over.</p>
            </div>

            <label className="form__check">
              <input type="checkbox" checked={form.news} onChange={set('news')} />
              <span>Send me Club Impz news and updates (optional)</span>
            </label>

            <label className="form__check">
              <input type="checkbox" required checked={form.terms} onChange={set('terms')} />
              <span>
                I agree to the <Link to="/terms" target="_blank" rel="noopener">Terms</Link> and{' '}
                <Link to="/privacy" target="_blank" rel="noopener">Privacy Policy</Link>
              </span>
            </label>

            <Turnstile ref={turnstileRef} onToken={setCaptcha} />
          </>
        )}

        {error && <p className="form__message form__message--error" role="alert">{error}</p>}

        <button type="submit" className="form__button"
          disabled={busy || underThirteen || (TURNSTILE_ON && !captcha) || !form.username || !form.email || !form.password || !form.age || !form.terms}>
          {busy ? 'Creating account…' : 'Sign Up'}
        </button>
      </form>
      <p className="form__links">Already have an account? <Link to="/login">Log in</Link></p>
    </div>
  );
}
