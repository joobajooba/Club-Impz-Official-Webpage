// The navbar profile picture opens this glass menu.
// Native popover: closes on Escape or a click outside, and works by keyboard.
import { lazy, Suspense, useId, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useAuth } from '../../lib/AuthContext.jsx';
import { supabase } from '../../lib/supabase.js';
import { impPicture, shortAddress } from '../../lib/wallet.js';
import './ProfileMenu.css';

// The wallet code is large: it only downloads when a player opens Connect Wallet.
const WalletLink = lazy(() => import('../../wallet/WalletLink.jsx'));

// onOpen: lets the navbar close its panel, so only one menu is open at a time.
export default function ProfileMenu({ className, onOpen }) {
  const menuId = useId();
  const popoverRef = useRef(null);
  const navigate = useNavigate();
  const { session, profile } = useAuth();
  const [walletOpen, setWalletOpen] = useState(false);
  const close = () => popoverRef.current?.hidePopover();

  const logOut = async () => {
    close();
    await supabase.auth.signOut();
    navigate('/');
  };

  return (
    <>
      <button type="button" className={className} popoverTarget={menuId} aria-label="Account menu">
        {session && profile?.avatar_imp && <img className="profile-menu__picture" src={impPicture(profile.avatar_imp)} alt="" />}
      </button>
      <div
        ref={popoverRef}
        id={menuId}
        popover="auto"
        className="profile-menu"
        onToggle={event => { if (event.newState === 'open') onOpen?.(); }}
      >
        {session ? (
          <>
            <p className="profile-menu__name">{profile?.username ?? 'Signed in'}</p>
            {profile?.wallet_address ? (
              <Link className="profile-menu__item profile-menu__wallet" to="/profile" onClick={close}
                aria-label={`Wallet ${shortAddress(profile.wallet_address)}, linked. Manage it on My Profile`}>
                {shortAddress(profile.wallet_address)}
              </Link>
            ) : profile?.age_group === '18_plus' && ( // wallets are 18 and over; the server checks this too
              <button type="button" className="profile-menu__item" onClick={() => { close(); setWalletOpen(true); }}>Connect Wallet</button>
            )}
            <Link className="profile-menu__item" to="/profile" onClick={close}>My Profile</Link>
            <button type="button" className="profile-menu__item" onClick={logOut}>Log Out</button>
          </>
        ) : (
          <>
            <Link className="profile-menu__item" to="/login" onClick={close}>Log In</Link>
            <Link className="profile-menu__item" to="/signup" onClick={close}>Sign Up</Link>
          </>
        )}
      </div>
      {walletOpen && session && (
        <Suspense fallback={null}>
          <WalletLink onClose={() => setWalletOpen(false)} />
        </Suspense>
      )}
    </>
  );
}
