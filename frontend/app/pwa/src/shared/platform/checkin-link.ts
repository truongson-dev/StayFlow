/**
 * The pre-check-in link names the accommodation, `/checkin?accommodation=<id>`; there is no public lookup, so the id
 * only needs to be a plausible path segment. The backend answers 404 for an unknown or closed accommodation.
 */
export function readCheckinAccommodation(search: string = window.location.search): string | null {
  const value = new URLSearchParams(search).get('accommodation')?.trim() ?? '';
  return /^[A-Za-z0-9_-]{1,64}$/.test(value) ? value : null;
}

export interface HotelCheckinLink {
  accommodationId: string;
  /** Constructed locally; never the scanned URL or any credential it may carry. */
  path: string;
}

/** Only this app's hotel declaration URL can change the entry destination. */
export function readHotelCheckinLink(
  raw: string,
  { origin, basePath = '' }: { origin: string; basePath?: string },
): HotelCheckinLink | null {
  try {
    const url = new URL(raw);
    const localOrigin = new URL(origin).origin;
    const path = `${basePath.replace(/\/$/, '')}/checkin`;
    if (
      !['http:', 'https:'].includes(url.protocol) ||
      url.origin !== localOrigin ||
      url.username ||
      url.password ||
      url.hash ||
      ![path, `${path}/`].includes(url.pathname) ||
      url.searchParams.getAll('accommodation').length !== 1 ||
      [...url.searchParams.keys()].some((key) => key !== 'accommodation')
    )
      return null;
    const accommodationId = readCheckinAccommodation(url.search);
    if (!accommodationId) return null;
    return { accommodationId, path: `${path}?accommodation=${encodeURIComponent(accommodationId)}` };
  } catch {
    return null;
  }
}
