import { useCallback, useRef, useState } from 'react';

/**
 * Prevents duplicate concurrent executions when a user clicks an action button
 * twice (even before React finishes re-rendering disabled states).
 */
export function useActionGuard() {
  const inFlightRef = useRef<Set<string>>(new Set());
  const [busyKeys, setBusyKeys] = useState<Record<string, boolean>>({});

  const isBusy = useCallback((key: string): boolean => Boolean(busyKeys[key]), [busyKeys]);

  const runGuarded = useCallback(
    async <T,>(key: string, task: () => Promise<T>): Promise<T | undefined> => {
      if (inFlightRef.current.has(key)) {
        return undefined;
      }
      inFlightRef.current.add(key);
      setBusyKeys((prev) => ({ ...prev, [key]: true }));
      try {
        return await task();
      } finally {
        inFlightRef.current.delete(key);
        setBusyKeys((prev) => {
          const next = { ...prev };
          delete next[key];
          return next;
        });
      }
    },
    []
  );

  return { runGuarded, isBusy };
}
