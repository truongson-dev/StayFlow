import { z } from 'zod';
import { CLIENT_HEADER, type ClientTelemetry } from './client-telemetry';

export type ApiError =
  | {
      kind: 'http';
      message: string;
      status: number;
      code?: string;
      /** Values the caller interpolates into its own translation of `code`. */
      params?: Readonly<Record<string, string | number | boolean>>;
      requestId?: string;
      retryAfterSeconds?: number;
    }
  | { kind: 'network' | 'validation' | 'aborted'; message: string };

export type ApiResult<T> = { ok: true; data: T } | { ok: false; error: ApiError };

/** Query/mutation functions must reject failures instead of caching ok:false as data. */
export class ApiRequestError extends Error {
  override readonly name = 'ApiRequestError';
  constructor(readonly error: ApiError) {
    super(error.message);
  }
}

export function unwrapApiResult<T>(result: ApiResult<T>): T {
  if (!result.ok) throw new ApiRequestError(result.error);
  return result.data;
}

/**
 * How an app renews credentials after the server rejects them. The HTTP layer knows nothing about sessions: it only
 * asks, once per request, whether the same request may go out again.
 */
export interface CredentialRecovery {
  /**
   * Whose credentials sign requests right now, or null when none do. A request is never resent once this value
   * differs from the one it was first sent under, so a sign-out or an account switch cannot hand it to another identity.
   */
  scope: () => string | number | null;
  /** Renews the credentials the rejected request carried; resolves true when the request may be sent once more. */
  renew: (rejected: { headers: Headers; error: ApiError }) => Promise<boolean>;
}

export interface HttpClientOptions {
  baseUrl: string;
  /** Paired lifecycle hook covers credentials, transport, body parsing and validation. */
  onRequestStart?: (method: string) => () => void;
  fetcher?: typeof fetch;
  /** App wiring supplies credentials; the HTTP layer knows nothing about sessions. */
  getHeaders?: (method: string) => NonNullable<RequestInit['headers']> | Promise<NonNullable<RequestInit['headers']>>;
  /** Active UI language, sent as Accept-Language so server-rendered copy follows the user. */
  getLanguage?: () => string;
  /** Authenticated clients only: a 401 on a request that carried credentials renews them and resends it once. */
  recoverCredentials?: CredentialRecovery;
  /**
   * The app's identity: every request carries its `X-StayFlow-Client` header, and a 5xx answer or an unreachable API is
   * counted as a client failure. Left out only by tests and tools that are not an app.
   */
  telemetry?: ClientTelemetry;
}

export interface HttpRequestOptions extends RequestInit {
  /** Public credential/token exchanges must not inherit an expired Authorization header. */
  omitAuthorization?: boolean;
  query?: Readonly<Record<string, string | number | boolean | null | undefined>>;
  /** Serialize a JSON body and set its content type. Do not combine with body. */
  json?: unknown;
}

const errorBodySchema = z.object({
  code: z.string().min(1).max(128).optional(),
  params: z.record(z.string().max(64), z.union([z.string().max(2048), z.number(), z.boolean()])).nullish(),
  message: z.string().min(1).max(2048).nullish(),
  // Communication uses Spring ProblemDetail; other modules return code/message.
  detail: z.string().min(1).max(2048).optional(),
  title: z.string().min(1).max(2048).optional(),
});

function readFailure(error: unknown, signal?: AbortSignal | null): ApiError {
  if (signal?.aborted || (error instanceof Error && error.name === 'AbortError')) {
    return { kind: 'aborted', message: 'Request aborted' };
  }
  return { kind: 'network', message: 'Unable to reach or read API' };
}

/** Shared by JSON, binary and streaming transports; backend has several error shapes. */
export async function normalizeHttpError(response: Response, signal?: AbortSignal | null): Promise<ApiError> {
  // A proxy may return HTML/empty bodies: preserve HTTP status even without a JSON error.
  let payload: unknown;
  try {
    payload = await response.json();
  } catch (error: unknown) {
    if (signal?.aborted || (error instanceof Error && error.name === 'AbortError')) {
      return readFailure(error, signal);
    }
  }
  const parsed = errorBodySchema.safeParse(payload);
  const requestId = response.headers.get('x-request-id');
  // Current backend cooldown handlers emit delta-seconds, not an HTTP date.
  const retryAfter = response.headers.get('retry-after');
  const retryAfterSeconds = retryAfter !== null && /^\d+$/.test(retryAfter) ? Number(retryAfter) : undefined;
  return {
    kind: 'http',
    status: response.status,
    message: parsed.success
      ? (parsed.data.message ?? parsed.data.detail ?? parsed.data.title ?? 'API request failed')
      : 'API request failed',
    ...(parsed.success && parsed.data.code ? { code: parsed.data.code } : {}),
    ...(parsed.success && parsed.data.params ? { params: parsed.data.params } : {}),
    ...(requestId && requestId.length <= 256 ? { requestId } : {}),
    ...(retryAfterSeconds !== undefined && Number.isSafeInteger(retryAfterSeconds) ? { retryAfterSeconds } : {}),
  };
}

/** A body that was already read once cannot go out again. */
export function isResendableBody(body: RequestInit['body']): boolean {
  return !(typeof ReadableStream !== 'undefined' && body instanceof ReadableStream);
}

/**
 * Sends a request and returns its successful response; every failure is an `ApiRequestError`. When the server answers
 * 401 to a request that carried credentials, the app renews them and the same request (same headers, same body, so the
 * same Idempotency-Key) is sent once more. A second 401 is final.
 */
export async function sendWithCredentialRecovery(
  recovery: CredentialRecovery | undefined,
  send: () => Promise<{ response: Response; headers: Headers }>,
  { signal, resendable = true }: { signal?: AbortSignal | null; resendable?: boolean } = {},
): Promise<Response> {
  const credentialScope = recovery?.scope() ?? null;
  let attempt = await send();
  if (attempt.response.ok) return attempt.response;
  let error = await normalizeHttpError(attempt.response, signal);
  if (
    recovery &&
    resendable &&
    attempt.response.status === 401 &&
    credentialScope !== null &&
    attempt.headers.has('authorization')
  ) {
    const renewed = await recovery.renew({ headers: attempt.headers, error }).then(
      (value) => value,
      () => false,
    );
    if (signal?.aborted) throw new ApiRequestError({ kind: 'aborted', message: 'Request aborted' });
    if (renewed && recovery.scope() === credentialScope) {
      attempt = await send();
      if (attempt.response.ok) return attempt.response;
      error = await normalizeHttpError(attempt.response, signal);
    }
  }
  throw new ApiRequestError(error);
}

/** Endpoint paths and response schemas are supplied by the owning slice. */
export function createHttpClient({
  baseUrl,
  fetcher = fetch,
  getHeaders,
  getLanguage,
  onRequestStart,
  recoverCredentials,
  telemetry,
}: HttpClientOptions) {
  async function sendRequest<T>(
    path: string,
    schema: z.ZodType<T>,
    init: HttpRequestOptions = {},
    responseType: 'json' | 'blob' | 'void' = 'json',
  ): Promise<ApiResult<T>> {
    const { query, json, omitAuthorization, ...requestInit } = init;
    if (json !== undefined && init.body != null) {
      return { ok: false, error: { kind: 'validation', message: 'Supply either json or body' } };
    }
    // Only owner-relative API paths are accepted; credentials must never go to another origin.
    if (/^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(path)) {
      return { ok: false, error: { kind: 'validation', message: 'Expected a relative API path' } };
    }
    let url: URL;
    let body: RequestInit['body'] = requestInit.body;
    try {
      url = new URL(`${baseUrl.replace(/\/$/, '')}/${path.replace(/^\//, '')}`);
      for (const [key, value] of Object.entries(query ?? {})) {
        if (value !== null && value !== undefined) url.searchParams.set(key, String(value));
      }
      if (json !== undefined) body = JSON.stringify(json);
    } catch {
      return { ok: false, error: { kind: 'validation', message: 'Invalid request URL or JSON body' } };
    }
    let response: Response;
    try {
      response = await sendWithCredentialRecovery(
        recoverCredentials,
        async () => {
          if (init.signal?.aborted) throw new ApiRequestError(readFailure(undefined, init.signal));
          const headers = new Headers(await getHeaders?.((requestInit.method ?? 'GET').toUpperCase()));
          new Headers(requestInit.headers).forEach((value, key) => headers.set(key, value));
          if (omitAuthorization) headers.delete('authorization');
          if (!headers.has('accept')) headers.set('accept', responseType === 'blob' ? '*/*' : 'application/json');
          const language = getLanguage?.();
          if (language && !headers.has('accept-language')) headers.set('accept-language', language);
          if (json !== undefined && !headers.has('content-type')) headers.set('content-type', 'application/json');
          // The app's identity is not a caller choice.
          if (telemetry) headers.set(CLIENT_HEADER, telemetry.header);
          if (init.signal?.aborted) throw new ApiRequestError(readFailure(undefined, init.signal));
          let response: Response;
          try {
            response = await fetcher(url.toString(), { ...requestInit, headers, body });
          } catch (error: unknown) {
            if (readFailure(error, init.signal).kind === 'network') telemetry?.report('network');
            throw error;
          }
          if (response.status >= 500) telemetry?.report('api_5xx');
          return { response, headers };
        },
        { signal: init.signal, resendable: isResendableBody(body) },
      );
    } catch (error: unknown) {
      if (error instanceof ApiRequestError) return { ok: false, error: error.error };
      return { ok: false, error: readFailure(error, init.signal) };
    }
    try {
      if (responseType === 'void') {
        const text = await response.text();
        if (text.trim().length !== 0)
          return { ok: false, error: { kind: 'validation', message: 'Expected an empty API response' } };
      }
      const payload: unknown =
        responseType === 'void'
          ? undefined
          : responseType === 'blob'
            ? await response.blob()
            : response.status === 204
              ? undefined
              : await response.json();
      const parsed = schema.safeParse(payload);
      if (!parsed.success) {
        return { ok: false, error: { kind: 'validation', message: 'Unexpected API response' } };
      }
      return { ok: true, data: parsed.data };
    } catch (error: unknown) {
      if (error instanceof SyntaxError) {
        return { ok: false, error: { kind: 'validation', message: 'Invalid JSON response' } };
      }
      return { ok: false, error: readFailure(error, init.signal) };
    }
  }
  async function request<T>(
    path: string,
    schema: z.ZodType<T>,
    init: HttpRequestOptions = {},
    responseType: 'json' | 'blob' | 'void' = 'json',
  ): Promise<ApiResult<T>> {
    const finish = onRequestStart?.(init.method ?? 'GET');
    try {
      return await sendRequest(path, schema, init, responseType);
    } finally {
      finish?.();
    }
  }
  return {
    request: <T>(path: string, schema: z.ZodType<T>, init?: HttpRequestOptions) => request(path, schema, init),
    /** Only use for endpoints whose backend contract intentionally returns an empty body. */
    requestVoid: (path: string, init?: HttpRequestOptions): Promise<ApiResult<void>> =>
      request(path, z.undefined(), init, 'void'),
    /** Authenticated binary resources share the same transport/error/cancellation boundary. */
    requestBlob: (path: string, init?: HttpRequestOptions) => request(path, z.custom<Blob>(), init, 'blob'),
  };
}

export type HttpClient = ReturnType<typeof createHttpClient>;
