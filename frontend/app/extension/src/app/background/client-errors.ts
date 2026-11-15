import { observeClientErrors } from '@repo/shared/api';
import { appConfig } from '../config';
import { extensionTelemetry } from '../providers/client-telemetry';

/** The service worker is its own JS context: its uncaught errors and rejections are counted like a page's. */
export function installClientErrorBackground() {
  observeClientErrors(extensionTelemetry(appConfig.apiBaseUrl), self);
}
