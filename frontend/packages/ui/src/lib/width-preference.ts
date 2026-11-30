export interface WidthPreferenceOptions {
  /** localStorage key of the saved width. */
  key: string;
  /** Rounds and bounds every width, saved or typed, so a stored value can never break the layout. */
  clamp: (width: number) => number;
  /** Width of a panel nobody has resized yet; it may follow the window. */
  fallback: () => number;
  /** Window media queries `fallback` depends on: subscribers are told when one of them changes. */
  fallbackQueries?: readonly string[];
  /** Reads a stored text as a width; `null` rejects it. Defaults to a finite number. */
  parse?: (stored: string) => number | null;
}

export interface WidthPreference {
  get(): number;
  set(width: number): void;
  /** Same shape as `useSyncExternalStore`'s subscribe; the returned function removes every listener. */
  subscribe(notify: () => void): () => void;
}

const parseNumber = (stored: string) => (stored.trim() && Number.isFinite(Number(stored)) ? Number(stored) : null);

/**
 * A panel width the user chose by dragging: remembered across reloads and shared by every window of the same origin.
 * One implementation serves every resizable navigation, each app supplying only its own key, limits and default.
 * Browser storage may be unavailable (private window, blocked site data): the choice then lasts for this window only.
 */
export function createWidthPreference({
  key,
  clamp,
  fallback,
  fallbackQueries = [],
  parse = parseNumber,
}: WidthPreferenceOptions): WidthPreference {
  const listeners = new Set<() => void>();
  let current: number | undefined;
  return {
    get() {
      if (current !== undefined) return current;
      try {
        const saved = window.localStorage.getItem(key);
        const width = saved === null ? null : parse(saved);
        if (width !== null) return (current = clamp(width));
      } catch {
        // Use the adaptive layout when browser storage is unavailable.
      }
      return clamp(fallback());
    },
    set(width) {
      current = clamp(width);
      try {
        window.localStorage.setItem(key, String(current));
      } catch {
        // Keep the manual choice in this window when browser storage is unavailable.
      }
      listeners.forEach((notify) => notify());
    },
    subscribe(notify) {
      listeners.add(notify);
      const queries = fallbackQueries.map((query) => window.matchMedia(query));
      const onStorage = (event: StorageEvent) => {
        if (event.key !== key && event.key !== null) return;
        current = undefined;
        notify();
      };
      queries.forEach((query) => query.addEventListener('change', notify));
      window.addEventListener('storage', onStorage);
      return () => {
        listeners.delete(notify);
        queries.forEach((query) => query.removeEventListener('change', notify));
        window.removeEventListener('storage', onStorage);
      };
    },
  };
}
