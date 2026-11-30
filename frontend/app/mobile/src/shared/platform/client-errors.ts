import type { ClientTelemetry } from '@repo/shared/api';

/**
 * Counts the uncaught JavaScript errors React Native routes to its global handler, then lets the previous handler
 * (the red box in development, the crash path in release) run unchanged. Returns the cleanup.
 */
export function observeNativeErrors(telemetry: Pick<ClientTelemetry, 'report'>) {
  const previous = ErrorUtils.getGlobalHandler();
  const handler: typeof previous = (error, isFatal) => {
    telemetry.report('js_error');
    previous(error, isFatal);
  };
  ErrorUtils.setGlobalHandler(handler);
  return () => {
    if (ErrorUtils.getGlobalHandler() === handler) ErrorUtils.setGlobalHandler(previous);
  };
}
