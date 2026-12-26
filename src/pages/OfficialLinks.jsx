import { useState } from 'react';
import usePageTitle from './usePageTitle.js';
import Dialog from '../components/Dialog/Dialog.jsx';
import { LINKS } from '../siteLinks.js';
import discordLogo from '../assets/logos/discord-symbol-blurple.svg';
import openseaLogo from '../assets/logos/opensea-mark-circle-blue.svg';
import xLogoWhite from '../assets/logos/x-logo-white.svg'; // from X's official logo pack
import xLogoBlack from '../assets/logos/x-logo-black.svg'; // the same shape in black, for the light theme
import './Home.css'; // the shared .button and .rounded-corners styles
import './OfficialLinks.css';

// To add a link: put its address in src/siteLinks.js, its logo in src/assets/logos, then add a line here.
// `size` is the logo's share of the square, to make different logo shapes look the same size.
// `logoLight`: a second version for the light theme, for one-colour logos that would vanish on it.
const OFFICIAL = [
  { name: 'Discord', href: LINKS.discord, logo: discordLogo, size: '58%' },
  { name: 'OpenSea', href: LINKS.collection, logo: openseaLogo, size: '52%' },
  { name: 'X', href: LINKS.x, logo: xLogoWhite, logoLight: xLogoBlack, size: '42%' },
];

export default function OfficialLinks() {
  usePageTitle('Official Links | Club Impz');
  const [leaving, setLeaving] = useState(null); // the link the visitor picked, shown in the pop-up first

  return (
    <div className="links-page">
      <h1 className="links-page__title">Official Links</h1>
      <p className="links-page__intro">These are the only official Club Impz links. Select a logo to visit.</p>

      <ul className="links-page__list">
        {OFFICIAL.map(link => (
          <li key={link.name}>
            <button type="button" className="link-tile" onClick={() => setLeaving(link)}>
              <span className="link-tile__square">
                {/* The size is set through the DOM, which the security policy allows. */}
                <img className={`link-tile__logo${link.logoLight ? ' link-tile__logo--dark-theme' : ''}`} src={link.logo} alt="" style={{ '--logo-share': link.size }} draggable="false" />
                {link.logoLight && (
                  <img className="link-tile__logo link-tile__logo--light-theme" src={link.logoLight} alt="" style={{ '--logo-share': link.size }} draggable="false" />
                )}
              </span>
              <span className="link-tile__name">{link.name}</span>
            </button>
          </li>
        ))}
      </ul>

      <Dialog open={!!leaving} onClose={() => setLeaving(null)} labelledBy="leaving-title" className="leaving">
        {leaving && (
          <>
            <h2 id="leaving-title" className="dialog__title">Leaving Club Impz</h2>
            <p className="leaving__text">This link will take you to {leaving.name}. Do you want to continue?</p>
            <p className="leaving__address">{leaving.href}</p>
            <div className="leaving__buttons">
              <button type="button" className="leaving__cancel" onClick={() => setLeaving(null)}>Cancel</button>
              <a className="button button--brand rounded-corners leaving__continue" href={leaving.href} target="_blank" rel="noopener noreferrer"
                onClick={() => setLeaving(null)}>
                Continue<span className="visually-hidden"> (opens in a new tab)</span>
              </a>
            </div>
          </>
        )}
      </Dialog>
    </div>
  );
}
