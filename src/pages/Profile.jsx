import { useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router';
import usePageTitle from './usePageTitle.js';
import { supabase } from '../lib/supabase.js';
import { useAuth } from '../lib/AuthContext.jsx';
import { COUNTRIES } from '../lib/countries.js';

const AGE_LABELS = { '13_17': '13 to 17', '18_plus': '18 or over' };

export default function Profile() {
  usePageTitle('My Profile | Club Impz');
  const { session, profile, loading, reloadProfile } = useAuth();
  const [country, setCountry] = useState('');
  const [news, setNews] = useState(false);
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!profile) return;
    setCountry(profile.country ?? '');
    setNews(profile.news_opt_in);
  }, [profile]);

  if (loading) return null;
  if (!session) return <Navigate to="/login" replace />;
  if (!profile) return null;

  const save = async event => {
    event.preventDefault();
    setBusy(true);
    setMessage(null);
    // The database only lets players change these two fields, and only on their own row.
    const { error } = await supabase
      .from('profiles')
      .update({ country: country || null, news_opt_in: news })
      .eq('id', session.user.id);
    setBusy(false);
    if (error) return setMessage({ type: 'error', text: 'We could not save your changes. Please try again.' });
    await reloadProfile();
    setMessage({ type: 'success', text: 'Saved.' });
  };

  return (
    <div className="form-page">
      <h1>My Profile</h1>
      <form className="form" onSubmit={save}>
        <div className="form__field">
          <span className="form__label">Username</span>
          <p className="form__readonly">{profile.username}</p>
        </div>
        <div className="form__field">
          <span className="form__label">Age group</span>
          <p className="form__readonly">{AGE_LABELS[profile.age_group]}</p>
        </div>
        <div className="form__field">
          <span className="form__label">Terms agreed</span>
          <p className="form__readonly">
            Version {profile.terms_version}, on {new Date(profile.terms_accepted_at).toLocaleDateString()}
            <br />
            {/* shortcut: links show the current pages; once terms change, link each version's archived copy instead */}
            <Link to="/terms">Read the Terms</Link> · <Link to="/privacy">Read the Privacy Policy</Link>
          </p>
        </div>
        <div className="form__field">
          <label className="form__label" htmlFor="pr-country">Country</label>
          <select id="pr-country" value={country} onChange={e => setCountry(e.target.value)}>
            <option value="">Prefer not to say</option>
            {COUNTRIES.map(c => <option key={c.code} value={c.code}>{c.name}</option>)}
          </select>
          <p className="form__hint">Shown next to your username on the Members page if you are 18 or over.</p>
        </div>
        <label className="form__check">
          <input type="checkbox" checked={news} onChange={e => setNews(e.target.checked)} />
          <span>Send me Club Impz news and updates</span>
        </label>
        {message && (
          <p className={`form__message form__message--${message.type}`} role={message.type === 'error' ? 'alert' : 'status'}>
            {message.text}
          </p>
        )}
        <button type="submit" className="form__button" disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</button>
      </form>
    </div>
  );
}
