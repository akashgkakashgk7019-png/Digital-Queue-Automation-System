import { useCallback, useEffect, useState } from 'react';

export interface NavigationHistoryController<T> {
  current: T;
  previous: T | null;
  canGoBack: boolean;
  depth: number;
  navigate: (next: T) => void;
  goBack: (fallback?: T) => T | null;
  replace: (next: T) => void;
  reset: (entry: T) => void;
}

const MAX_HISTORY_DEPTH = 50;

/**
 * Stack-based navigation history hook so Back buttons always navigate to the
 * immediately previous page/tab/step rather than jumping blindly to a hardcoded root.
 */
export function useNavigationHistory<T>(
  initialEntry: T,
  isEqual: (a: T, b: T) => boolean = (a, b) => a === b
): NavigationHistoryController<T> {
  const [stack, setStack] = useState<T[]>([initialEntry]);

  const navigate = useCallback(
    (next: T) => {
      setStack((prev) => {
        const current = prev[prev.length - 1];
        if (current !== undefined && isEqual(current, next)) {
          return prev;
        }
        const updated = [...prev, next];
        if (updated.length > MAX_HISTORY_DEPTH) {
          return updated.slice(updated.length - MAX_HISTORY_DEPTH);
        }
        return updated;
      });
    },
    [isEqual]
  );

  const goBack = useCallback(
    (fallback?: T): T | null => {
      let target: T | null = null;
      setStack((prev) => {
        if (prev.length > 1) {
          target = prev[prev.length - 2];
          return prev.slice(0, -1);
        }
        if (fallback !== undefined && !isEqual(prev[0], fallback)) {
          target = fallback;
          return [fallback];
        }
        return prev;
      });
      return target;
    },
    [isEqual]
  );

  const replace = useCallback((next: T) => {
    setStack((prev) => {
      if (prev.length === 0) return [next];
      return [...prev.slice(0, -1), next];
    });
  }, []);

  const reset = useCallback((entry: T) => {
    setStack([entry]);
  }, []);

  const current = stack[stack.length - 1] ?? initialEntry;
  const previous = stack.length > 1 ? stack[stack.length - 2] : null;

  return {
    current,
    previous,
    canGoBack: stack.length > 1,
    depth: stack.length,
    navigate,
    goBack,
    replace,
    reset,
  };
}

/**
 * Preserves form draft state in sessionStorage (gracefully falling back to
 * in-memory state if storage is unavailable) so switching tabs or clicking Back
 * never wipes out entered form values.
 */
export function useDraftState<T>(
  storageKey: string,
  initialValue: T
): [T, React.Dispatch<React.SetStateAction<T>>, () => void] {
  const [value, setValue] = useState<T>(() => {
    if (typeof window === 'undefined') return initialValue;
    try {
      const raw = window.sessionStorage.getItem(storageKey);
      if (raw !== null) {
        return JSON.parse(raw) as T;
      }
    } catch {
      // Ignore storage read errors in restricted iframe environments
    }
    return initialValue;
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      window.sessionStorage.setItem(storageKey, JSON.stringify(value));
    } catch {
      // Ignore quota / privacy storage errors
    }
  }, [storageKey, value]);

  const clearDraft = useCallback(() => {
    setValue(initialValue);
    if (typeof window === 'undefined') return;
    try {
      window.sessionStorage.removeItem(storageKey);
    } catch {
      // Ignore storage errors
    }
  }, [storageKey, initialValue]);

  return [value, setValue, clearDraft];
}
