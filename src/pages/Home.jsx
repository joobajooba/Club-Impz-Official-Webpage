import usePageTitle from './usePageTitle.js';

export default function Home() {
  usePageTitle('Club Impz');
  return <h1 className="visually-hidden">Club Impz</h1>;
}
