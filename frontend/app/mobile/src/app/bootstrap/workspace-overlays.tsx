import type { ReactNode } from 'react';
import type { Identity } from '@repo/entities/session';
import { SupportPage } from '../../pages/support';
import { GuestQrDialog } from '../../widgets/guest-qr-dialog';
import { ShiftEndingDialog } from '../../widgets/shift-ending-dialog';
import type { PlatformRuntime } from '../providers/platform-runtime';
import type { useGuestQrHandOver } from './use-guest-qr-hand-over';
import type { useShiftEnding } from './use-shift-ending';
import type { WorkspaceDependencies } from './workspace-context';

/** Full-screen layers above the workspace: support, the shift-ending prompt, the update sheet and the guest QR. */
export function WorkspaceOverlays({
  runtime,
  dependencies,
  identity,
  apiBaseUrl,
  imageHeaders,
  gated,
  workspaceReady,
  workspaceMounted,
  foreground,
  supportOpen,
  onCloseSupport,
  shiftEnding,
  updateSheet,
  guestQr,
}: {
  runtime: PlatformRuntime;
  dependencies: WorkspaceDependencies;
  identity: Identity | undefined;
  apiBaseUrl: string;
  imageHeaders: Record<string, string>;
  gated: boolean;
  workspaceReady: boolean;
  workspaceMounted: boolean;
  foreground: boolean;
  supportOpen: boolean;
  onCloseSupport: () => void;
  shiftEnding: ReturnType<typeof useShiftEnding>;
  updateSheet: ReactNode;
  guestQr: ReturnType<typeof useGuestQrHandOver>;
}) {
  return (
    <>
      {workspaceMounted && supportOpen && identity && (
        <SupportPage
          dependencies={{ ...dependencies, getScope: runtime.getSessionScope, multipart: runtime.multipart }}
          actorId={identity.id}
          actorType={identity.type}
          baseUrl={apiBaseUrl}
          headers={imageHeaders}
          onClose={onCloseSupport}
        />
      )}
      {!gated && workspaceReady && shiftEnding.open && shiftEnding.shiftEnd && (
        <ShiftEndingDialog
          expectedEndAt={shiftEnding.shiftEnd}
          heldCount={shiftEnding.heldCount}
          pending={shiftEnding.pending}
          error={shiftEnding.error}
          onRelease={shiftEnding.release}
          onExtend={shiftEnding.extend}
          onClose={shiftEnding.dismiss}
        />
      )}
      {updateSheet}
      {/* Unmounted in the background so the guest QR never shows in the app switcher. */}
      {!gated && workspaceReady && foreground && guestQr.current && (
        <GuestQrDialog
          key={guestQr.current.reservationId}
          handOver={guestQr.current}
          dependencies={dependencies}
          last={guestQr.last}
          pending={guestQr.pending}
          error={guestQr.error}
          onDone={guestQr.done}
          onClose={guestQr.dismiss}
        />
      )}
    </>
  );
}
