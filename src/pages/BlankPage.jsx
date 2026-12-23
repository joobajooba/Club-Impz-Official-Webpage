import usePageTitle from './usePageTitle.js';

// Empty for now: only a heading for screen readers, no invented content.
export default function BlankPage({ title }) {
  usePageTitle(`${title} | Club Impz`);
  return <h1 className="visually-hidden">{title}</h1>;
}
