import { CLIENT_HEADER, type ClientIdentity } from './client-telemetry';
import { ApiRequestError, sendWithCredentialRecovery, type CredentialRecovery } from './http-client';

export interface SSEEvent {
  event: string;
  data: string;
  id?: string;
}

export interface EventStreamSubscribeOptions {
  method?: 'GET' | 'POST';
  json?: unknown;
  signal?: AbortSignal;
  onEvent: (event: SSEEvent) => void;
}

export interface EventStreamClient {
  /** Resolves on a clean EOF; the owner decides whether and when to reconnect. */
  subscribe(path: string, options: EventStreamSubscribeOptions): Promise<void>;
}

export interface EventStreamClientOptions {
  baseUrl: string;
  fetcher?: typeof fetch;
  /** Evaluated for each connection, including owner-triggered reconnects. */
  getHeaders?: () => NonNullable<RequestInit['headers']> | Promise<NonNullable<RequestInit['headers']>>;
  /** A 401 on a connection that carried credentials renews them and connects once more. */
  recoverCredentials?: CredentialRecovery;
  /** Sends the app's `X-StayFlow-Client` header. A stream reconnects on its own, so its failures are not counted. */
  telemetry?: ClientIdentity;
}

// Bound incomplete lines/events as well as completed data. Measured in UTF-16 code units.
const maxEventCharacters = 1_048_576;

function validation(message: string): ApiRequestError {
  return new ApiRequestError({ kind: 'validation', message });
}

function aborted(): ApiRequestError {
  return new ApiRequestError({ kind: 'aborted', message: 'Request aborted' });
}

/** Fetch is required because native EventSource cannot attach bearer credentials. */
export function createEventStreamClient({
  baseUrl,
  fetcher = fetch,
  getHeaders,
  recoverCredentials,
  telemetry,
}: EventStreamClientOptions): EventStreamClient {
  return {
    async subscribe(path, { signal, onEvent, method = 'GET', json }) {
      // Reject URL-like and backslash paths before obtaining credentials.
      if (
        /^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(path) ||
        path.includes('\\') ||
        [...path].some((character) => character.charCodeAt(0) <= 32)
      ) {
        throw validation('Expected a relative API path');
      }
      let url: URL;
      try {
        url = new URL(`${baseUrl.replace(/\/$/, '')}/${path.replace(/^\//, '')}`);
        if (url.origin !== new URL(baseUrl).origin) throw new Error('Unexpected origin');
      } catch {
        throw validation('Invalid event stream URL');
      }
      let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
      const cancel = () => {
        void reader?.cancel().catch(() => undefined);
      };
      try {
        if (signal?.aborted) throw aborted();
        if (json !== undefined && method !== 'POST') throw validation('JSON stream body requires POST');
        const response = await sendWithCredentialRecovery(
          recoverCredentials,
          async () => {
            const headers = new Headers(await getHeaders?.());
            headers.set('accept', 'text/event-stream');
            if (telemetry) headers.set(CLIENT_HEADER, telemetry.header);
            if (json !== undefined) headers.set('content-type', 'application/json');
            if (signal?.aborted) throw aborted();
            return {
              response: await fetcher(url.toString(), {
                method,
                body: json === undefined ? undefined : JSON.stringify(json),
                headers,
                signal,
                cache: 'no-store',
                redirect: 'error',
              }),
              headers,
            };
          },
          { signal },
        );
        if (response.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() !== 'text/event-stream') {
          await response.body?.cancel();
          throw validation('Expected a text/event-stream response');
        }
        if (!response.body) throw validation('Event stream response has no body');
        reader = response.body.getReader();
        signal?.addEventListener('abort', cancel, { once: true });
        if (signal?.aborted) {
          cancel();
          throw aborted();
        }
        const decoder = new TextDecoder('utf-8');
        let line = '';
        let data: string[] = [];
        let event = '';
        let id: string | undefined;
        let size = 0;
        let skipLf = false;
        function consumeLine() {
          if (line === '') {
            if (data.length > 0)
              onEvent({ event: event || 'message', data: data.join('\n'), ...(id !== undefined ? { id } : {}) });
            data = [];
            event = '';
            size = 0;
          } else if (!line.startsWith(':')) {
            const separator = line.indexOf(':');
            const field = separator === -1 ? line : line.slice(0, separator);
            let value = separator === -1 ? '' : line.slice(separator + 1);
            if (value.startsWith(' ')) value = value.slice(1);
            if (field === 'data') data.push(value);
            if (field === 'event') event = value;
            if (field === 'id' && !value.includes('\0')) id = value;
          }
          line = '';
        }
        function consume(text: string) {
          for (const character of text) {
            if (signal?.aborted) throw aborted();
            if (skipLf) {
              skipLf = false;
              if (character === '\n') continue;
            }
            size += character.length;
            if (size > maxEventCharacters) throw validation('Event stream event exceeds size limit');
            if (character === '\r' || character === '\n') {
              consumeLine();
              skipLf = character === '\r';
            } else line += character;
          }
        }
        for (;;) {
          const chunk = await reader.read();
          if (signal?.aborted) throw aborted();
          if (chunk.done) {
            consume(decoder.decode());
            break;
          }
          consume(decoder.decode(chunk.value, { stream: true }));
        }
        // SSE dispatch requires a blank line; an incomplete final event is discarded.
      } catch (error: unknown) {
        if (signal?.aborted || (error instanceof Error && error.name === 'AbortError')) throw aborted();
        if (error instanceof ApiRequestError) throw error;
        throw new ApiRequestError({ kind: 'network', message: 'Unable to reach or read API' });
      } finally {
        signal?.removeEventListener('abort', cancel);
        if (reader) {
          await reader.cancel().catch(() => undefined);
          reader.releaseLock();
        }
      }
    },
  };
}
