import usePageTitle from './usePageTitle.js';
import './ComingSoon.css';

// Menu pages that aren't built yet: the page's name and "Coming soon!", no invented content.
export default function ComingSoon({ title }) {
  usePageTitle(`${title} | Club Impz`);
  return (
    <div className="coming-soon">
      <h1 className="coming-soon__title">{title}</h1>
      <p className="coming-soon__text">Coming soon!</p>
    </div>
  );
}
