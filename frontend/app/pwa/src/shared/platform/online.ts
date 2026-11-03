/** Calls `online` whenever the browser reports the network is back; returns its cancel. */
export function subscribeBrowserOnline(online: () => void) {
  const changed = () => {
    if (navigator.onLine) online();
  };
  window.addEventListener('online', changed);
  return () => window.removeEventListener('online', changed);
}
