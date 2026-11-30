import { createClientTelemetry, type ClientTelemetry } from '@repo/shared/api';
import { getAppVersion } from '../../shared/platform';

let telemetry: ClientTelemetry | undefined;

/** One telemetry per JS context (service worker, side panel, sign-in window), so the report throttle is per session. */
export function extensionTelemetry(baseUrl: string): ClientTelemetry {
  return (telemetry ??= createClientTelemetry({
    app: 'extension',
    version: getAppVersion(),
    baseUrl,
    // The service worker has no page, so nothing leaves it; the side panel and sign-in window do.
    lifecycle: typeof window === 'undefined' ? undefined : window,
  }));
}
