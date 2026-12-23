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
    </div>
  );
}
