/** Real mobile pages with synthetic HTTP; no device permissions or app runtime are started. */
import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { UIProvider, Stack, MobileSubHeader } from '../../packages/ui/src/index';
import { createHttpClient } from '../../packages/shared/api';
import { createI18n, I18nProvider } from '../../packages/shared/i18n';
import { canOpenTaskChat } from '../../packages/features/send-message';
import type { Channel } from '../../packages/entities/conversation';
import { ChannelsPage } from '../../app/mobile/src/pages/channels/ui/channels-page';
import { ChannelPage } from '../../app/mobile/src/pages/channels/ui/channel-page';
import {
  MobileHeaderActionsProvider,
  MobileHeaderRefresh,
} from '../../app/mobile/src/widgets/mobile-header/ui/header-refresh';
import { TaskDetailPage } from '../../app/mobile/src/pages/tasks/ui/task-detail-page';
import { HotelTimeZoneProvider, mobileCatalogs, mobileNamespace } from '../../app/mobile/src/shared/lib';

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
const client = createHttpClient({ baseUrl: location.origin });
const dependencies = {
  client,
  queryClient,
  sessionScope: 'fixture',
  accommodationId: 'hotel',
  multipart: {
    build: async () => {
      throw new Error('Native media is outside this component fixture');
    },
  },
};
const noop = () => {};
const denied = () => false;
const i18n = createI18n({ [mobileNamespace]: mobileCatalogs }, 'vi');
const parameters = new URLSearchParams(location.search);
const role = parameters.get('role') ?? 'manager';
const actor = {
  id: role,
  type: role === 'owner' ? ('OWNER' as const) : ('STAFF' as const),
  roleCodes: role === 'manager' ? ['manager'] : [],
  permissionCodes: ['communication.message.send'],
};
function Conversation({ channelId, onBack }: { channelId: string; onBack?: () => void }) {
  return (
    <ChannelPage
      dependencies={{ ...dependencies, channelId }}
      staffId={actor.id}
      onBack={onBack}
      canSend
      canEdit={false}
      canVoice={false}
      onPickMedia={async () => []}
      onReleaseMedia={() => {}}
      apiBaseUrl={location.origin}
      imageHeaders={{}}
    />
  );
}
function Fixture() {
  const [channel, setChannel] = useState<Channel>();
  const task = parameters.has('task');
  return (
    <Stack height="100dvh" minHeight={0} backgroundColor="$background">
      {!channel && (
        <MobileSubHeader
          title={task ? 'Chi tiết công việc' : 'Trao đổi'}
          onBack={() => setChannel(undefined)}
          action={task ? <MobileHeaderRefresh busy={false} /> : undefined}
        />
      )}
      {task ? (
        <>
          <TaskDetailPage
            dependencies={dependencies}
            id="task"
            staffId={actor.id}
            roleCodes={actor.roleCodes}
            canClaim={denied}
            canComplete={false}
            canAssign={denied}
            canDispatch={false}
            canReadRooms={false}
            canOpenConversation={(item) => canOpenTaskChat(actor, item)}
            onPickEvidence={async () => null}
            onCompleteEvidence={async () => {
              throw new Error('Not exercised');
            }}
            renderConversation={() => <Conversation channelId="task-chat" />}
            apiBaseUrl={location.origin}
            imageHeaders={{}}
            onNavigationState={noop}
          />
        </>
      ) : channel ? (
        <Conversation channelId={channel.id} onBack={() => setChannel(undefined)} />
      ) : (
        <ChannelsPage
          dependencies={dependencies}
          onOpen={setChannel}
          onClose={noop}
          onDragMove={noop}
          onDragEnd={noop}
          busy={false}
        />
      )}
    </Stack>
  );
}
createRoot(document.getElementById('root')!).render(
  <UIProvider>
    <I18nProvider i18n={i18n}>
      <HotelTimeZoneProvider value="Asia/Ho_Chi_Minh">
        <QueryClientProvider client={queryClient}>
          <MobileHeaderActionsProvider>
            <Fixture />
          </MobileHeaderActionsProvider>
        </QueryClientProvider>
      </HotelTimeZoneProvider>
    </I18nProvider>
  </UIProvider>,
);
