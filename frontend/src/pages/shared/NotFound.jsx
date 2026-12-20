// Fallback page for unknown URLs.

import { Link } from 'react-router-dom';

export default function NotFound() {
  return (
    <div className="mx-auto max-w-md px-4 py-16 text-center">
      <h1 className="text-4xl font-bold text-ink">404</h1>
      <p className="mt-2 text-muted">Sorry, we could not find that page.</p>
      <Link
        to="/"
        className="mt-6 inline-block rounded-lg bg-primary px-6 py-2.5 font-medium text-white hover:bg-primary-dark"
      >
        Back to home
      </Link>
    </div>
  );
}
