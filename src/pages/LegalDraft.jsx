import usePageTitle from './usePageTitle.js';
import { TERMS_VERSION } from '../lib/terms.js';

// Placeholder Terms / Privacy page. The real text must be written (ideally checked by a lawyer) before launch.
export default function LegalDraft({ title }) {
  usePageTitle(`${title} (Draft) | Club Impz`);
  return (
    <div className="form-page">
      <p className="draft-banner">DRAFT: placeholder only. This is not the final {title}.</p>
      <h1>{title}</h1>
      <p className="form__hint">Version {TERMS_VERSION}</p>
      {title === 'Privacy Policy' && (
        <>
          <h2>Wallets</h2>
          <p>
            If you link a wallet, we store its full public address and the date you proved you own it. You prove it by
            signing a free message: we never ask for a transaction, your recovery phrase or your private key.
          </p>
          <h2>What the Members page shows</h2>
          <p>
            Your username, join date and Impz counts. If you are 18 or over, also your region (if you chose one) and a
            shortened wallet address, like 0x71c7…8976f. Your email, age group and full wallet address are never shown.
          </p>
        </>
      )}
    </div>
  );
}
