import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { UIProvider, uiCatalogs, MobileChatHeader } from '@di/ui';
import { createI18n, I18nProvider } from '@repo/shared/i18n';
import { createHttpClient } from '@repo/shared/api';
import type { FileInput, MultipartPart } from '@repo/shared/platform';
import { ChannelPage } from '../../../app/mobile/src/pages/channels';
import { mobileCatalogs } from '../../../app/mobile/src/shared/lib';

const fixture: {
  files: FileInput[];
  picks: { source: string; limit: number }[];
  preparations: string[][];
  failPreparation: boolean;
  released: string[];
  deferPicker: boolean;
  finishPicker: () => void;
  unmount: () => void;
} = {
  files: [],
  picks: [],
  preparations: [],
  failPreparation: false,
  released: [],
  deferPicker: false,
  finishPicker: () => {},
  unmount: () => root.unmount(),
};
Object.assign(window, { chatFixture: fixture });
const locale = new URLSearchParams(location.search).get('locale');
const i18n = createI18n({ mobile: mobileCatalogs, ui: uiCatalogs }, locale === 'en' || locale === 'ko' ? locale : 'vi');
const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
const client = createHttpClient({ baseUrl: location.origin });
async function build(parts: readonly MultipartPart[]) {
  const body = new FormData();
  const prepared: string[] = [];
  fixture.preparations.push(prepared);
  for (const part of parts) {
    if (part.kind === 'json') body.append(part.name, JSON.stringify(part.value));
    if (part.kind === 'text') body.append(part.name, part.value);
    if (part.kind === 'file') {
      prepared.push(part.file.name);
      if (fixture.failPreparation && prepared.length === 2) {
        fixture.failPreparation = false;
        throw new Error('Synthetic second-file preparation failure');
      }
      body.append(part.name, new Blob(['fixture'], { type: part.file.mediaType }), part.file.name);
    }
  }
  return body;
}
const root = createRoot(document.getElementById('root')!);
root.render(
  <I18nProvider i18n={i18n}>
    <UIProvider>
      <QueryClientProvider client={queryClient}>
        <div style={{ height: '100dvh', display: 'flex', flexDirection: 'column' }}>
          <MobileChatHeader title="Buồng phòng" />
          <ChannelPage
            dependencies={{
              client,
              queryClient,
              sessionScope: 'fixture',
              accommodationId: 'hotel',
              channelId: 'channel',
              multipart: { build },
            }}
            staffId="staff"
            canSend
            canEdit
            canVoice={false}
            apiBaseUrl={location.origin}
            imageHeaders={{}}
            onReleaseMedia={(files) => {
              fixture.released.push(...files.map((file) => file.name));
            }}
            onPickMedia={async (source, limit) => {
              fixture.picks.push({ source, limit });
              if (fixture.deferPicker)
                await new Promise<void>((resolve) => {
                  fixture.finishPicker = resolve;
                });
              return fixture.files;
            }}
          />
        </div>
      </QueryClientProvider>
    </UIProvider>
  </I18nProvider>,
);
