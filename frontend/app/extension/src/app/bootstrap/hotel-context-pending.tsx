import type { ReactNode } from 'react';
import { Button, Text, ToastNotice } from '@di/ui';
import { describeError, translateMessage, translateUi } from '@/shared/lib';
import { OperationsShell, type OperationTab } from '@/widgets/operations-shell';

/** The shell while the hotel's operational context is read, or why it could not be, with a retry. */
export function HotelContextPending({
  updateBanner,
  dutyControl,
  tabs,
  onTab,
  actorName,
  actorEmail,
  onSettings,
  onProfile,
  contextError,
  accommodationError,
  onRetry,
  updateGuide,
}: {
  updateBanner: ReactNode;
  dutyControl: ReactNode;
  tabs: OperationTab[];
  onTab: (tab: OperationTab) => void;
  actorName: string | null | undefined;
  actorEmail: string | null | undefined;
  onSettings: () => void;
  onProfile: () => void;
  contextError: unknown;
  accommodationError: unknown;
  onRetry: () => void;
  updateGuide: ReactNode;
}) {
  return (
    <OperationsShell
      updateBanner={updateBanner}
      title={translateUi('Lưu trú')}
      dutyControl={dutyControl}
      tab={null}
      tabs={tabs}
      onTab={onTab}
      actorName={actorName}
      actorEmail={actorEmail}
      onSettings={onSettings}
      onProfile={onProfile}
    >
      {contextError || accommodationError ? (
        <>
          <ToastNotice tone="error" eventKey={contextError ?? accommodationError}>
            {translateMessage(describeError(contextError ?? accommodationError))}
          </ToastNotice>
          <Button onPress={onRetry}>{translateUi('Thử lại')}</Button>
        </>
      ) : (
        <Text role="status">{translateUi('Đang tải…')}</Text>
      )}
      {updateGuide}
    </OperationsShell>
  );
}
