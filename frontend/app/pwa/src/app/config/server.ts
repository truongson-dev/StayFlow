/** Server-only proxy destination. Deployment must supply it before Next starts/builds. */
export function pwaBackendOrigin(value: string | undefined): string {
  if (!value?.trim()) throw new Error('PWA_API_BASE_URL is required; configure the backend origin in the environment');
  try {
    const origin = new URL(value);
    if (
      !['http:', 'https:'].includes(origin.protocol) ||
      origin.username ||
      origin.password ||
      origin.pathname !== '/' ||
      origin.search ||
      origin.hash
    )
      throw new Error();
    return origin.origin;
  } catch {
    throw new Error('PWA_API_BASE_URL must be a credential-free HTTP(S) backend origin without an API path');
  }
}
