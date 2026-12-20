// Shared loading spinner and retryable error state for data-backed pages.

export default function PageState({ loading, error, onRetry, children }) {
  if (loading) {
    return (
      <div role="status" aria-live="polite" className="flex flex-col items-center justify-center gap-2 p-8 text-muted">
        <span className="h-6 w-6 animate-spin rounded-full border-2 border-border border-t-primary" />
        <span className="text-sm">Loading...</span>
      </div>
    );
  }
  if (error) {
    return (
      <div role="alert" className="mx-auto max-w-md rounded-xl border border-danger/30 bg-danger/5 p-6 text-center">
        <p className="text-sm font-medium text-danger">{error}</p>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="mt-3 rounded-lg border border-primary bg-surface px-4 py-2 text-sm font-medium text-primary hover:bg-primary/10"
          >
            Try again
          </button>
        )}
      </div>
    );
  }
  return children;
}
