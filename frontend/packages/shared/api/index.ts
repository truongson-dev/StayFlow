export { ApiRequestError, createHttpClient, unwrapApiResult } from './http-client';
export type {
  ApiError,
  ApiResult,
  CredentialRecovery,
  HttpClient,
  HttpClientOptions,
  HttpRequestOptions,
} from './http-client';
export { API_ERROR_CODES, apiErrorCode, isApiErrorCode } from './error-codes';
export type { ApiErrorCode } from './error-codes';
export { apiErrorField } from './field-error';
export {
  clockTime,
  nonBlankText,
  passwordLengthRange,
  positiveNumber,
  retryAfterSeconds,
  toMegabytes,
  uploadLimitMegabytes,
} from './error-params';
export type { ApiErrorParams } from './error-params';
export { createQueryClient, shouldRetryQuery } from './query-client';
export { useReadPagesUntil } from './read-pages-until';
export type { PagedQuery } from './read-pages-until';
export { createEventStreamClient } from './event-stream';
export { createStreamOwner, reconnectLimit, runReconnectingStream } from './event-stream-reconnect';
export type { ReconnectingStreamOptions } from './event-stream-reconnect';
export type {
  EventStreamClient,
  EventStreamClientOptions,
  EventStreamSubscribeOptions,
  SSEEvent,
} from './event-stream';

export { createRequestActivity } from './request-activity';

export {
  CLIENT_APPS,
  CLIENT_ERROR_INTERVAL_MS,
  CLIENT_ERROR_KINDS,
  CLIENT_HEADER,
  createClientTelemetry,
  observeClientErrors,
} from './client-telemetry';
export type {
  ClientApp,
  ClientErrorEvent,
  ClientErrorEventTarget,
  ClientErrorKind,
  ClientIdentity,
  ClientTelemetry,
  ClientTelemetryOptions,
} from './client-telemetry';
