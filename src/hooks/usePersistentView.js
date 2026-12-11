import { useCallback, useState } from 'react';

const isView = (value) => value === 'grid' || value === 'list';

export function usePersistentView(storageKey, fallback = 'grid', initial = null) {
  const [view, setViewState] = useState(() => {
    try {
      const saved = window.localStorage.getItem(storageKey);
      if (isView(saved)) return saved;
    } catch {
      // Storage unavailable: fall through to the URL value or default.
    }
    return isView(initial) ? initial : fallback;
  });

  const setView = useCallback((next) => {
    if (!isView(next)) return;
    setViewState(next);
    try {
      window.localStorage.setItem(storageKey, next);
    } catch {
      // Keep the in-memory choice.
    }
  }, [storageKey]);

  return [view, setView];
}
