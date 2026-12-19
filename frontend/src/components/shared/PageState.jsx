// Shows "Loading...", or an error with a Try again button, otherwise the page content.
// Replace with A's Spinner / EmptyState when those exist.

export default function PageState({ loading, error, onRetry, children }) {
  if (loading) return <p className="p-6 text-center text-muted">Loading...</p>;
  if (error) {
    return (
      <div className="p-6 text-center">
        <p className="text-danger">{error}</p>
        {onRetry && (
          <button onClick={onRetry} className="mt-3 rounded-lg border border-primary px-4 py-2 text-sm text-primary">
            Try again
          </button>
        )}
      </div>
    );
  }
  return children;
}
