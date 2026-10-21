/** One exact loopback origin for the disposable backend policy and the guest browser gateway. */
export function pwaFixtureConfiguration(port, basePath = '') {
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('Invalid PWA fixture port');
  const origin = `http://127.0.0.1:${port}`;
  return { origin, appUrl: `${origin}${basePath}`, gatewayPort: String(port) };
}
