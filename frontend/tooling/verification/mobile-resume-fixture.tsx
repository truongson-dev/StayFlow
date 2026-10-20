import { useEffect, useState, useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import { useQuery, QueryClientProvider } from '@tanstack/react-query';
import { UIProvider, Stack } from '@di/ui';
import { createI18n, I18nProvider } from '@repo/shared/i18n';
import { identityQueryOptions } from '@repo/entities/session';
import { myAccessQueryOptions, requiresStaffWorkShift } from '@repo/entities/access';
import { useCurrentWorkShift } from '@repo/entities/staff';
import { channelSchema } from '@repo/entities/conversation';
import { createAppRuntime } from '../../app/mobile/src/app/providers/runtime';
import { createCommunicationRuntime } from '../../app/mobile/src/app/providers/communication-runtime';
import { useWorkspaceDutyAdmission } from '../../app/mobile/src/app/bootstrap/use-workspace-duty';
import { useNotifications } from '../../app/mobile/src/app/bootstrap/use-notifications';
import { useCommunication } from '../../app/mobile/src/app/bootstrap/use-communication';
import { ChannelPage } from '../../app/mobile/src/pages/channels/ui/channel-page';
import { HotelTimeZoneProvider, mobileCatalogs, mobileNamespace } from '../../app/mobile/src/shared/lib';
import { emitAppState } from './mobile-resume-fixture/native-platform';

const appRuntime = createAppRuntime({ apiBaseUrl: location.origin }, { now: () => performance.now() });
appRuntime.sessionStore.getState().establish({
  status: 'AUTHENTICATED',
  accessToken: 'fixture-access',
  refreshToken: 'fixture-refresh',
  tokenType: 'Bearer',
  expiresAt: '2030-01-01T00:00:00Z',
  serverTime: '2026-10-31T00:00:00Z',
});
const counts = { connects: 0, disconnects: 0, streams: 0 };
let disconnectMedia = () => {};
let resync = () => {};
let rotatePush: ((token: string) => void) | undefined;
let rotations = 0;
const communication = createCommunicationRuntime(appRuntime, location.origin, {
  createMedia: (options) => {
    disconnectMedia = () => options?.onDisconnected?.();
    return {
      connect: async () => {
        counts.connects++;
      },
      disconnect: async () => {
        counts.disconnects++;
      },
      setTransmitting: async () => {},
    };
  },
  push: {
    tokens: {
      getToken: async () => 'initial-native-fixture-token',
      subscribe: (listener) => {
        rotatePush = listener;
        return () => {
          rotatePush = undefined;
        };
      },
    },
    storage: { get: async () => 'stable-id', set: async () => {}, remove: async () => {} },
    createDeviceId: () => 'stable-id',
  },
  streamFetch: async (_url, init) => {
    counts.streams++;
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        resync = () => controller.enqueue(new TextEncoder().encode('event: resync\ndata: {"channelId":"channel"}\n\n'));
        init?.signal?.addEventListener('abort', () => controller.close(), { once: true });
      },
    });
    return new Response(body, { headers: { 'Content-Type': 'text/event-stream' } });
  },
});
const runtime = { ...appRuntime, communication };
const channel = channelSchema.parse({
  id: 'channel',
  accommodationId: 'hotel',
  taskId: null,
  name: 'Buồng phòng',
  description: null,
  sortOrder: 0,
  active: true,
  voiceOpen: true,
  createdAt: '2026-10-31T00:00:00Z',
  updatedAt: '2026-10-31T00:00:00Z',
});
const i18n = createI18n({ [mobileNamespace]: mobileCatalogs }, 'vi');
const idle = { phase: 'idle', transmitting: false, ended: false };
const noSubscription = () => () => {};
const getIdle = () => idle;

function Workspace() {
  const scope = runtime.getSessionScope()!;
  const [foreground, setForeground] = useState(true);
  const identity = useQuery(identityQueryOptions(runtime.client, scope));
  const access = useQuery(myAccessQueryOptions(runtime.client, scope, 'hotel'));
  const duty = useCurrentWorkShift({
    client: runtime.client,
    sessionScope: scope,
    accommodationId: 'hotel',
    now: runtime.sessionStore.now,
    enabled: true,
    foreground,
    readTimeoutMs: 5000,
    retryIntervalMs: 3000,
  });
  const gate = useWorkspaceDutyAdmission({
    runtime,
    scope,
    accommodationId: 'hotel',
    requiresShift: identity.data?.type === 'STAFF' && requiresStaffWorkShift(access.data),
    endingShift: false,
    identity,
    access,
    duty,
  });
  useNotifications({
    runtime,
    scope,
    accommodationId: 'hotel',
    recipientId: 'staff',
    baseUrl: location.origin,
    enabled: gate.workspaceMounted,
    writesEnabled: gate.workspaceReady,
    isWorkspaceReady: () => gate.workspaceMountedRef.current,
    isWriteEnabled: gate.isWorkspaceReady,
    onDutyRejected: gate.dutyRejection.reject,
    onOpen: async () => {},
  });
  const [client] = useState(() => runtime.createScopedClient(scope, gate.canRequest));
  const connections = useCommunication(
    runtime,
    scope,
    gate.workspaceMounted,
    gate.verifyCommunicationAccess,
    gate.isWorkspaceReady,
    channel,
    { accommodationId: 'hotel', voiceOnDuty: duty.onDuty, onDutyRejected: gate.dutyRejection.reject },
  );
  const voice = connections.internal?.resource.voice;
  const state = useSyncExternalStore(voice?.store.subscribe ?? noSubscription, voice?.store.getState ?? getIdle);
  useEffect(() => {
    if (voice) void voice.joinOnOpen();
  }, [voice]);
  function resume() {
    emitAppState('active');
    setForeground(true);
    void identity.refetch();
    void access.refetch();
  }
  return (
    <Stack height="100dvh">
      <div>
        <button
          onClick={() => {
            emitAppState('background');
            setForeground(false);
          }}
        >
          Screen off
        </button>
        <button onClick={resume}>Screen on</button>
        <button onClick={() => rotatePush?.(`rotated-native-fixture-token-${++rotations}`)}>Rotate push token</button>
        <button onClick={disconnectMedia}>Lose transport</button>
        <button onClick={() => resync()}>Live resync</button>
        <button onClick={() => void runtime.signOut.signOut()}>Sign out</button>
        <output data-testid="gate">
          {gate.workspaceReady ? 'verified' : gate.workspaceMounted ? 'rechecking' : 'locked'}
        </output>
        <output data-testid="identity">{identity.status}</output>
        <output data-testid="access">{access.status}</output>
        <output data-testid="voice">{state.phase}</output>
        <output data-testid="counts">{JSON.stringify(counts)}</output>
      </div>
      {gate.workspaceMounted && access.data?.permissionCodes.includes('communication.channel.read') ? (
        <ChannelPage
          dependencies={{
            client,
            queryClient: runtime.queryClient,
            sessionScope: scope,
            accommodationId: 'hotel',
            channelId: 'channel',
          }}
          staffId="staff"
          canSend
          canEdit
          canVoice={false}
          sendingEnabled={gate.workspaceReady}
          onPickMedia={async () => []}
          onReleaseMedia={() => {}}
          apiBaseUrl={location.origin}
          imageHeaders={{}}
        />
      ) : (
        <p>Shift gate</p>
      )}
    </Stack>
  );
}
function Fixture() {
  const session = useSyncExternalStore(runtime.sessionStore.subscribe, runtime.sessionStore.getState);
  return session.session ? <Workspace /> : <p>Signed out</p>;
}
createRoot(document.getElementById('root')!).render(
  <QueryClientProvider client={runtime.queryClient}>
    <I18nProvider i18n={i18n}>
      <UIProvider>
        <HotelTimeZoneProvider value="Asia/Ho_Chi_Minh">
          <Fixture />
        </HotelTimeZoneProvider>
      </UIProvider>
    </I18nProvider>
  </QueryClientProvider>,
);
