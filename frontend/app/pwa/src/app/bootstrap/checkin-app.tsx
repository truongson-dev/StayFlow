'use client';

import { Suspense, useCallback, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { useSearchParams } from 'next/navigation';
import { QueryClientProvider, useQuery } from '@tanstack/react-query';
import type { UITheme } from '@di/ui';
import {
  checkinOptionsQueryOptions,
  ownCheckinGroupQueryOptions,
  type CreatedCheckinGroup,
} from '@repo/entities/checkin-group';
import { CheckinDeclarationPage, type CheckinDeclarationState } from '@/pages/checkin-declaration';
import { readCheckinAccommodation, readGuestOrigin, setGuestTheme, useGuestTheme } from '@/shared/platform';
import { createPwaConfig } from '../config';
import { createCheckinGroupRuntime, LanguageProvider, pwaTelemetry, type CheckinGroupRuntime } from '../providers';
import { UIRegistry } from '../providers/ui-registry';
import { GuestShell } from './guest-shell';
import { GuestTermsFields } from '@/widgets/guest-terms';
import { useGuestTerms } from './use-guest-terms';
import { useClientErrorReporting } from './use-client-error-reporting';

/** Pre-check-in entry (`/checkin?accommodation=<id>`): no stay QR session, only a check-in group token. */
export function CheckinApp() {
  const theme = useGuestTheme();
  useClientErrorReporting();
  return (
    <LanguageProvider>
      <UIRegistry theme={theme}>
        <Suspense
          fallback={
            <GuestShell theme={theme} setTheme={setGuestTheme}>
              <CheckinDeclarationPage
                state={{ status: 'restoring' }}
                onCreated={async () => undefined}
                onExpiry={() => undefined}
                onForget={async () => undefined}
              />
            </GuestShell>
          }
        >
          <CheckinBootstrap theme={theme} />
        </Suspense>
      </UIRegistry>
    </LanguageProvider>
  );
}

const idle = () => () => undefined;

function CheckinBootstrap({ theme }: { theme: UITheme }) {
  const search = useSearchParams();
  const requestedAccommodation = readCheckinAccommodation(search?.toString() ?? '');
  const terms = useGuestTerms(requestedAccommodation);
  const welcomeTerms = <GuestTermsFields checked={terms.checked} onCheckedChange={terms.setChecked} />;
  // undefined until mounted: the link is read on the client only.
  const [runtime, setRuntime] = useState<CheckinGroupRuntime | null | undefined>(undefined);
  useEffect(() => {
    const accommodationId = requestedAccommodation;
    if (!accommodationId) {
      setRuntime(null);
      return;
    }
    const baseUrl = createPwaConfig(readGuestOrigin()).apiBaseUrl;
    const next = createCheckinGroupRuntime({ baseUrl, accommodationId, telemetry: pwaTelemetry(baseUrl) });
    setRuntime(next);
    void next.restore();
    return () => next.dispose();
  }, [requestedAccommodation]);
  const runtimeState = useSyncExternalStore(
    runtime ? runtime.subscribe : idle,
    () => runtime?.getState() ?? null,
    () => null,
  );
  // The new declaration opens on its QR at once: the button keeps its pending state until the group is read.
  const onCreated = useCallback(
    async (created: CreatedCheckinGroup) =>
      runtime?.adopt(created, ({ client, scope }) =>
        runtime.queryClient.prefetchQuery(
          ownCheckinGroupQueryOptions({ client, scope, accommodationId: runtime.accommodationId }),
        ),
      ),
    [runtime],
  );
  const expiryScope = runtimeState?.status === 'active' ? runtimeState.scope : undefined;
  const onExpiry = useCallback(
    (expiresAt: string) => {
      if (expiryScope) void runtime?.rememberExpiry(expiresAt, expiryScope).catch(() => undefined);
    },
    [runtime, expiryScope],
  );
  const onForget = useCallback(async () => {
    await runtime?.forget();
    terms.setChecked(false);
  }, [runtime, terms.setChecked]);

  let state: CheckinDeclarationState;
  if (requestedAccommodation === null) state = { status: 'invalid-link' };
  else if (
    !runtime ||
    runtime.accommodationId !== requestedAccommodation ||
    !runtimeState ||
    runtimeState.status === 'restoring'
  )
    state = { status: 'restoring' };
  else if (runtimeState.status === 'none')
    state = {
      status: 'none',
      lost: runtimeState.lost,
      publicClient: runtime.publicClient,
      accommodationId: runtime.accommodationId,
    };
  else
    state = {
      status: 'active',
      dependencies: {
        client: runtimeState.client,
        queryClient: runtime.queryClient,
        scope: runtimeState.scope,
        accommodationId: runtime.accommodationId,
      },
    };

  if (!runtime || runtime.accommodationId !== requestedAccommodation)
    return (
      <GuestShell theme={theme} setTheme={setGuestTheme}>
        <CheckinDeclarationPage
          state={state}
          onCreated={onCreated}
          onExpiry={onExpiry}
          onForget={onForget}
          welcomeTerms={welcomeTerms}
          canStart={terms.checked}
          onStartTerms={terms.acknowledge}
        />
      </GuestShell>
    );
  return (
    <QueryClientProvider client={runtime.queryClient}>
      <CheckinShell theme={theme} runtime={runtime}>
        <CheckinDeclarationPage
          key={state.status === 'active' ? state.dependencies.scope : state.status}
          state={state}
          onCreated={onCreated}
          onExpiry={onExpiry}
          onForget={onForget}
          welcomeTerms={welcomeTerms}
          canStart={terms.checked}
          onStartTerms={terms.acknowledge}
        />
      </CheckinShell>
    </QueryClientProvider>
  );
}

/** The guest shell naming the hotel the link declares to, read from the public declaration options. */
function CheckinShell({
  theme,
  runtime,
  children,
}: {
  theme: UITheme;
  runtime: CheckinGroupRuntime;
  children: ReactNode;
}) {
  const options = useQuery(checkinOptionsQueryOptions(runtime.publicClient, runtime.accommodationId));
  return (
    <GuestShell
      theme={theme}
      setTheme={setGuestTheme}
      hotel={options.data ? { accommodationName: options.data.accommodationName } : null}
    >
      {children}
    </GuestShell>
  );
}
