/** This revision identifies our local acknowledgment UI, not a published or legally versioned document. */
export const guestTermsUiRevision = 'guest-terms-acknowledgment-1';
export const guestTermsStorageKey = 'stayflow-guest:terms-acknowledgment';

type GuestTermsAcknowledgment = { uiRevision: string; acknowledgedAt: string };
const listeners = new Set<() => void>();
// A blocked browser storage must not discard a choice made in this mounted page.
let chosen: GuestTermsAcknowledgment | null = null;

function savedAcknowledgment(): GuestTermsAcknowledgment | null {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(guestTermsStorageKey) ?? 'null');
    if (
      !value ||
      typeof value !== 'object' ||
      !('uiRevision' in value) ||
      value.uiRevision !== guestTermsUiRevision ||
      !('acknowledgedAt' in value) ||
      typeof value.acknowledgedAt !== 'string' ||
      !Number.isFinite(Date.parse(value.acknowledgedAt))
    )
      return null;
    return { uiRevision: guestTermsUiRevision, acknowledgedAt: value.acknowledgedAt };
  } catch {
    return null;
  }
}

export function getGuestTermsAcknowledged(): boolean {
  return typeof window !== 'undefined' && Boolean(chosen ?? savedAcknowledgment());
}

/** Local UX preference only: no credential, guest identity, hotel data or server consent record. */
export function acknowledgeGuestTerms(): void {
  if (typeof window === 'undefined') return;
  chosen = { uiRevision: guestTermsUiRevision, acknowledgedAt: new Date().toISOString() };
  try {
    localStorage.setItem(guestTermsStorageKey, JSON.stringify(chosen));
  } catch {
    /* The choice remains in memory for this page only. */
  }
  for (const listener of listeners) listener();
}

export function subscribeGuestTermsAcknowledgment(listener: () => void): () => void {
  listeners.add(listener);
  const storage = (event: StorageEvent) => {
    if (event.key === guestTermsStorageKey || event.key === null) {
      chosen = null;
      listener();
    }
  };
  window.addEventListener('storage', storage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', storage);
  };
}
