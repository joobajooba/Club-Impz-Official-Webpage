// The navbar profile picture opens this glass menu.
// Native popover: closes on Escape or a click outside, and works by keyboard.
import { useId, useRef } from 'react';
import { Link, useNavigate } from 'react-router';
import { useAuth } from '../../lib/AuthContext.jsx';
import { supabase } from '../../lib/supabase.js';
import './ProfileMenu.css';

export default function ProfileMenu({ className }) {
  const menuId = useId();
  const popoverRef = useRef(null);
  const navigate = useNavigate();
  const { session, profile } = useAuth();
  const close = () => popoverRef.current?.hidePopover();

  const logOut = async () => {
    close();
    await supabase.auth.signOut();
    navigate('/');
  };

  return (
    <>
      <button type="button" className={className} popoverTarget={menuId} aria-label="Account menu" />
      <div ref={popoverRef} id={menuId} popover="auto" className="profile-menu">
        {session ? (
          <>
            <p className="profile-menu__name">{profile?.username ?? 'Signed in'}</p>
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
    </>
  );
}
