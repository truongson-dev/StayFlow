import { useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button, LoadFailedState, Text, ToastNotice } from '@di/ui';
import { DesktopOverlay, DesktopOverlayClose, StatementDocument } from '@di/ui/desktop.web';
import { accommodationQueryOptions } from '@repo/entities/property';
import type { FolioAccount } from '@repo/entities/folio';
import { printDocument } from '@/shared/platform';
import { useConsoleText } from '@/shared/i18n';
import { checkoutBillDocument } from '../lib/checkout-bill';
import type { FolioRoomLookup } from '../lib/folio-view';
import type { ReservationFolioDependencies } from './reservation-folio-dialog';

/** The printable statement of one account. It records nothing; printing is the only thing it does. */
export function FolioStatementDialog({
  dependencies,
  account,
  accounts,
  accountLabel,
  roomOf,
  heading,
  details,
  updatedAt,
  timeZone,
  can,
  busy = false,
  onClose,
  onPrinted,
}: {
  dependencies: Pick<ReservationFolioDependencies, 'client' | 'sessionScope' | 'accommodationId'>;
  account: FolioAccount;
  accounts: readonly FolioAccount[];
  accountLabel: string;
  roomOf: FolioRoomLookup;
  heading: string;
  details: readonly { label: string; value: string }[];
  updatedAt: number;
  timeZone: string;
  can: (permission: string) => boolean;
  busy?: boolean;
  onClose: () => void;
  onPrinted?: () => void | Promise<void>;
}) {
  const { t, intl } = useConsoleText();
  const documentRef = useRef<HTMLElement>(null);
  const [printBlocked, setPrintBlocked] = useState(false);
  const canReadProperty = can('property.accommodation.read');
  const property = useQuery({
    ...accommodationQueryOptions(dependencies.client, dependencies.sessionScope, dependencies.accommodationId),
    enabled: canReadProperty,
  });
  const propertyPending = canReadProperty && (property.isPending || property.isError);
  const document = checkoutBillDocument({
    account,
    accounts,
    accountLabel,
    roomOf,
    property: canReadProperty ? property.data : undefined,
    details,
    updatedAt,
    timeZone,
    intl,
    t,
  });
  const print = () => {
    setPrintBlocked(false);
    void printDocument(documentRef.current, document.title).then(async (printed) => {
      setPrintBlocked(!printed);
      if (printed) await onPrinted?.();
    });
  };
  return (
    <DesktopOverlay
      mode="dialog"
      showClose
      title={t('Chi tiết bill')}
      subtitle={heading}
      onClose={onClose}
      footer={
        <>
          <DesktopOverlayClose intent="outline" onPress={onClose}>
            {t('Đóng')}
          </DesktopOverlayClose>
          <Button disabled={busy || propertyPending} onPress={print}>
            {t('In bill')}
          </Button>
        </>
      }
    >
      {propertyPending ? (
        property.isError ? (
          <LoadFailedState message={t('Chưa tải được thông tin khách sạn.')} onRetry={() => void property.refetch()} />
        ) : (
          <Text muted>{t('Đang tải…')}</Text>
        )
      ) : (
        <StatementDocument data={document} ref={documentRef} />
      )}
      {printBlocked && (
        <ToastNotice eventKey="print-blocked">
          {t('Không mở được bản in. Kiểm tra quyền cửa sổ bật lên rồi thử lại.')}
        </ToastNotice>
      )}
    </DesktopOverlay>
  );
}
