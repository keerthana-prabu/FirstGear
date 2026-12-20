// Loads data and tracks loading / error for a page (owner: Member B).
//   const { data, loading, error, reload } = useLoad(() => fetchSomething(), [dependencies]);
// Every list page needs a loading state, an error state and a retry (UX rule 1).

import { useCallback, useEffect, useState } from 'react';
import { friendlyError } from '../borm/errors.js';

export default function useLoad(loader, deps = []) {
  const [state, setState] = useState({ data: null, loading: true, error: '' });
  const [tick, setTick] = useState(0); // bumping this re-runs the loader

  useEffect(() => {
    let cancelled = false; // ignore the answer if the page was left or the inputs changed
    setState((s) => ({ ...s, loading: true, error: '' }));
    Promise.resolve()
      .then(loader) // also catches a loader that throws before it returns a promise
      .then((data) => {
        if (!cancelled) setState({ data, loading: false, error: '' });
      })
      .catch((err) => {
        if (!cancelled) setState({ data: null, loading: false, error: friendlyError(err) });
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { ...state, reload };
}
