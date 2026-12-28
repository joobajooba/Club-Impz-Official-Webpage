import { useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router';
import usePageTitle from './usePageTitle.js';
import { supabase } from '../lib/supabase.js';
import { useAuth } from '../lib/AuthContext.jsx';
import { COUNTRIES } from '../lib/countries.js';
import { impPicture, shortAddress, walletRequest } from '../lib/wallet.js';
import Dialog from '../components/Dialog/Dialog.jsx';

const AGE_LABELS = { '13_17': '13 to 17', '18_plus': '18 or over' };

export default function Profile() {
  usePageTitle('My Profile | Club Impz');
  const { session, profile, loading, reloadProfile } = useAuth();
  const [country, setCountry] = useState('');
  const [news, setNews] = useState(false);
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  const [picker, setPicker] = useState(null); // null (closed), 'loading', { imps } or { error }

  useEffect(() => {
    if (!profile) return;
    setCountry(profile.country ?? '');
    setNews(profile.news_opt_in);
  }, [profile]);

  if (loading) return null;
  if (!session) return <Navigate to="/login" replace />;
  if (!profile) return null;
  const adult = profile.age_group === '18_plus'; // wallets are 18 and over; the server checks this too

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

  // Goes through the server function: the website itself can never change the wallet.
  const disconnect = async () => {
    setConfirmDisconnect(false);
    setBusy(true);
    setMessage(null);
    const result = await walletRequest('disconnect');
    setBusy(false);
    if (result.error) return setMessage({ type: 'error', text: result.error });
    await reloadProfile();
    setMessage({ type: 'success', text: 'Wallet disconnected.' });
  };

  // The server checks the wallet's Impz on the blockchain; the website can never set the picture itself.
  const openPicker = async () => {
    setMessage(null);
    setPicker('loading');
    const result = await walletRequest('imps');
    setPicker(result.error ? { error: result.error } : { imps: result.imps });
    if (!result.error && result.picture !== profile.avatar_imp) await reloadProfile(); // taken down: no longer in the wallet
  };
  const choose = async imp => {
    setBusy(true);
    const result = await walletRequest('picture', { imp });
    setBusy(false);
    if (result.error) return setPicker({ ...picker, error: result.error });
    setPicker(null);
    await reloadProfile();
    setMessage({ type: 'success', text: imp ? `Profile picture set to Imp #${imp}.` : 'Profile picture removed.' });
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
          <span className="form__label">Profile picture</span>
          <div className="profile__picture-row">
            {profile.avatar_imp
              ? <img className="profile__picture" src={impPicture(profile.avatar_imp)} alt={`Imp #${profile.avatar_imp}`} />
              : <span className="profile__picture profile__picture--empty" aria-hidden="true" />}
            {profile.wallet_address ? (
              <div className="profile__picture-buttons">
                <button type="button" className="form__button form__button--quiet" disabled={busy} onClick={openPicker}>
                  {profile.avatar_imp ? 'Change picture' : 'Choose an Imp'}
                </button>
                {profile.avatar_imp && (
                  <button type="button" className="form__button form__button--quiet" disabled={busy} onClick={() => choose(null)}>Remove</button>
                )}
              </div>
            ) : (
              <p className="form__hint">
                {adult ? 'Connect a wallet to use one of your Impz. Only Impz can be used.' : 'Pictures come from a linked wallet, which is for players aged 18 and over.'}
              </p>
            )}
          </div>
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
          <span className="form__label">Wallet</span>
          {profile.wallet_address ? (
            <>
              <p className="form__readonly profile__wallet">
                {shortAddress(profile.wallet_address)}
                <br />
                <span className="form__hint">Verified on {new Date(profile.wallet_verified_at).toLocaleDateString()}</span>
              </p>
              <button type="button" className="form__button form__button--quiet" disabled={busy} onClick={() => setConfirmDisconnect(true)}>
                Disconnect wallet
              </button>
            </>
          ) : (
            <p className="form__readonly">
              {adult ? 'No wallet linked. Use Connect Wallet in the account menu.' : 'Connecting a wallet is for players aged 18 and over.'}
            </p>
          )}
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
      <Dialog open={!!picker} onClose={() => setPicker(null)} labelledBy="picker-title">
        <h2 id="picker-title" className="dialog__title">Choose your profile picture</h2>
        {picker === 'loading' && <p className="profile__confirm-text" role="status">Checking which Impz are in your wallet…</p>}
        {picker?.imps?.length === 0 && (
          <p className="profile__confirm-text">There are no Impz in your connected wallet yet. Only Impz can be used as a profile picture.</p>
        )}
        {picker?.imps?.length > 0 && (
          <ul className="profile__imps" aria-label="Impz in your wallet">
            {picker.imps.map(imp => (
              <li key={imp}>
                <button type="button" className="profile__imp" aria-pressed={imp === profile.avatar_imp} disabled={busy} onClick={() => choose(imp)}>
                  <img src={impPicture(imp)} alt="" loading="lazy" />
                  <span>#{imp}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {picker?.error && <p className="form__message form__message--error" role="alert">{picker.error}</p>}
        <div className="profile__confirm-buttons">
          <button type="button" className="form__button form__button--quiet" onClick={() => setPicker(null)}>Close</button>
        </div>
      </Dialog>
      <Dialog open={confirmDisconnect} onClose={() => setConfirmDisconnect(false)} labelledBy="disconnect-title">
        <h2 id="disconnect-title" className="dialog__title">Are you sure?</h2>
        <p className="profile__confirm-text">
          {profile.wallet_address && shortAddress(profile.wallet_address)} will be removed from your account and the Members page{profile.avatar_imp ? ', and your profile picture taken down' : ''}.
          You can link a wallet again at any time.
        </p>
        <div className="profile__confirm-buttons">
          <button type="button" className="form__button form__button--quiet" onClick={() => setConfirmDisconnect(false)}>Cancel</button>
          <button type="button" className="form__button" onClick={disconnect}>Disconnect wallet</button>
        </div>
      </Dialog>
    </div>
  );
}
