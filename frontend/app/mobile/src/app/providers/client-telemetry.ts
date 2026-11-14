import { fetch as expoFetch } from 'expo/fetch';
import { createClientTelemetry, type ClientTelemetry } from '@repo/shared/api';
import { appVersion } from '../../shared/platform';

let telemetry: ClientTelemetry | undefined;

/** One telemetry per app process, so the report throttle is per session. */
export function mobileTelemetry(baseUrl: string): ClientTelemetry {
  return (telemetry ??= createClientTelemetry({
    app: 'mobile',
    version: appVersion,
    baseUrl,
    fetcher: expoFetch as typeof fetch,
  }));
}
