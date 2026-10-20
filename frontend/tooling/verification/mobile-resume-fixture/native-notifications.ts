/** Browser substitutes only the native notification SDK boundary, never registration logic. */
export const isPushConfigured = () => true;
export const subscribeAppLanguage = () => () => {};
export const subscribeNativeNotifications = () => () => {};

export async function fetch(...[, init]: Parameters<typeof globalThis.fetch>) {
  return new Response(
    new ReadableStream<Uint8Array>({
      start(controller) {
        init?.signal?.addEventListener('abort', () => controller.close(), { once: true });
      },
    }),
    { headers: { 'Content-Type': 'text/event-stream' } },
  );
}
