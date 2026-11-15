import type { AppConfig } from '@repo/shared/config';
import { createAdoptGuestSession } from '@repo/features/adopt-guest-session';
import { createPlatformRuntime } from './platform-runtime';

/** Separate cache/store/client: issuing a QR never replaces the staff session. */
export function createGuestRuntime(config: AppConfig) {
  const runtime = createPlatformRuntime(config);
  const guest = createAdoptGuestSession(runtime);
  return {
    sessionStore: runtime.sessionStore,
    queryClient: runtime.queryClient,
    errors: runtime.errors,
    adopt: (credential: Parameters<typeof guest.adopt>[0]) =>
      runtime.transition('adopt-guest', () => runtime.beforeSessionEnds(() => guest.adopt(credential))),
    leave: () => runtime.transition('leave-guest', () => runtime.beforeSessionEnds(guest.leave)),
    scope(accommodationId: string) {
      const context = runtime.operations(accommodationId);
      return { dependencies: context.dependencies, dispose: context.dispose };
    },
    channel(accommodationId: string, channelId: string) {
      const channel = runtime.communication.channel(accommodationId, channelId);
      return { startStream: channel.startStream, stopStream: channel.stopStream, dispose: channel.dispose };
    },
    async dispose() {
      await runtime.resources.cleanup();
      guest.leave();
      runtime.signIn.dispose();
      runtime.recovery.dispose();
    },
  };
}
