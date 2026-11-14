/** Build-time network configuration. WXT loads .env files before config:resolved. */
export function resolveDevServerEnvironment(env: Record<string, string | undefined>) {
  const port = Number(env.WXT_DEV_SERVER_PORT ?? '3000');
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw new Error('WXT_DEV_SERVER_PORT must be an integer from 1 to 65535');
  const origin = new URL(env.WXT_DEV_SERVER_ORIGIN ?? `http://localhost:${port}`);
  if (
    origin.protocol !== 'http:' ||
    !['localhost', '127.0.0.1'].includes(origin.hostname) ||
    origin.username ||
    origin.password ||
    origin.pathname !== '/' ||
    origin.search ||
    origin.hash
  ) {
    throw new Error(
      'WXT_DEV_SERVER_ORIGIN must be an HTTP localhost/127.0.0.1 origin for Chrome MV3. Use an SSH tunnel for remote development.',
    );
  }
  return { host: env.WXT_DEV_SERVER_HOST?.trim() || '127.0.0.1', port, origin: origin.origin, strictPort: true };
}
