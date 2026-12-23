import { Link } from 'react-router';
import usePageTitle from './usePageTitle.js';

export default function NotFound() {
  usePageTitle('Page not found | Club Impz');
  return (
    <div className="not-found">
      <h1>Page not found</h1>
      <Link to="/">Go to the home page</Link>
    </div>
  );
}
