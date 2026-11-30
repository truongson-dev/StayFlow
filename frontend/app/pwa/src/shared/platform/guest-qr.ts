import { guestQrAvailableEvent, guestQrReadEvent } from '../qr-entry';

/** Consume the early page buffer once, with a direct-location fallback for non-Next hosts. */
export function consumeGuestQrFromLocation(): string | null {
  let buffered: string | null = null;
  if (typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(
      new CustomEvent(guestQrReadEvent, {
        detail: (value: string) => {
          buffered = value;
        },
      }),
    );
  }
  const fragment = window.location.hash;
  const params = new URLSearchParams(fragment.slice(1));
  if (!params.has('q') && !params.has('access_token')) return buffered;
  window.history.replaceState(window.history.state, '', `${window.location.pathname}${window.location.search}`);
  return fragment;
}

export function readGuestOrigin(): string {
  return window.location.origin;
}

/** Early QR links are buffered before hydration; mounted consumers also support ordinary hash changes. */
export function subscribeGuestQrLocation(callback: (credential: string) => void): () => void {
  const consume = () => {
    const credential = consumeGuestQrFromLocation();
    if (credential !== null) callback(credential);
  };
  window.addEventListener(guestQrAvailableEvent, consume);
  window.addEventListener('hashchange', consume);
  return () => {
    window.removeEventListener(guestQrAvailableEvent, consume);
    window.removeEventListener('hashchange', consume);
  };
}
