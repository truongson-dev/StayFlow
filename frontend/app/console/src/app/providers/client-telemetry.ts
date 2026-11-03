import { createClientTelemetry, type ClientTelemetry } from '@repo/shared/api';
import { appVersion } from '../config/client-version';

let telemetry: ClientTelemetry | undefined;

/** One telemetry per browser tab, so the report throttle is per session. */
export function consoleTelemetry(baseUrl: string): ClientTelemetry {
  return (telemetry ??= createClientTelemetry({
    app: 'console',
    version: appVersion,
    baseUrl,
    // No page during server rendering, so nothing leaves it.
    lifecycle: typeof window === 'undefined' ? undefined : window,
  }));
}
