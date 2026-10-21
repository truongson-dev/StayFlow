import { startNextHost } from './server-host.mjs';

/** Built PWA for synthetic HTTP component tests; the server owns its ephemeral port. */
export async function startPwaComponentHost() {
  const host = await startNext();
  return { ...host, origin: `${host.origin}${process.env.NEXT_PUBLIC_BASE_PATH ?? ''}` };
}

export { startPwaGateway, pwaGatewayAddress } from './pwa-gateway.mjs';

export function startNext(development = false) {
  return startNextHost('pwa', {
    development,
    timeoutMs: development ? 90_000 : 30_000,
    readyPath: `${process.env.NEXT_PUBLIC_BASE_PATH ?? ''}/`,
    env: { PWA_API_BASE_URL: 'http://stayflow-nginx' },
  });
}
