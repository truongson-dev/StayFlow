/** Consume the fragment locally: the token never enters an HTTP URL, referrer or browser storage. */
export function takeEmailLinkToken(): string {
  const token = new URLSearchParams(window.location.hash.slice(1)).get('token') ?? '';
  window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
  return token;
}

/** Mail links can navigate within an already-open onboarding page without remounting it. */
export function onEmailLinkChanged(onToken: (token: string) => void): () => void {
  const changed = () => onToken(takeEmailLinkToken());
  window.addEventListener('hashchange', changed);
  return () => window.removeEventListener('hashchange', changed);
}
