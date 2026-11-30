import { useState, type ReactNode } from 'react';
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import {
  ArrowRight,
  Button,
  ChevronDown,
  ExternalLink,
  LoadFailedState,
  RefreshCw,
  StatusPill,
  Text,
  ToastNotice,
  XStack,
} from '@di/ui';
import { CardActionsMenu, DesktopOverlay } from '@di/ui/desktop.web';
import { groupPaymentModeOptions } from '@repo/entities/checkin-group';
import {
  folioMoneyLines,
  folioRoomIds,
  roomFolioAccounts,
  stayFoliosQueryOptions,
  type FolioAccount as Account,
} from '@repo/entities/folio';
import { managedReservationGuestLabel, type ManagedReservation } from '@repo/entities/reservation';
import type { HttpClient } from '@repo/shared/api';
import { useConsoleText } from '@/shared/i18n';
import { requestError, useActiveScope } from '@/shared/lib';
import { accountTitle, folioLineView, stayDates } from '../lib/folio-view';
import { useFolioRooms } from '../lib/use-folio-rooms';
import { FolioAccount, folioActionPermissions } from './folio-account';
import { FolioMoneyDialog, type FolioMoneyAction } from './folio-money-dialog';
import { FolioStatementDialog } from './folio-statement-dialog';
import { PendingServiceCashNotice } from './pending-service-cash-notice';
import { FolioCheckoutNotice } from './folio-checkout-notice';
import styles from './reservation-folio.module.css';

export interface ReservationFolioDependencies {
  client: HttpClient;
  sessionScope: string;
  accommodationId: string;
  queryClient: QueryClient;
  getScope?: () => string | null;
}

export interface ReservationFolioDialogProps {
  dependencies: Omit<ReservationFolioDependencies, 'queryClient'> & { queryClient?: QueryClient };
  stay: ManagedReservation;
  timeZone: string;
  can: (permission: string) => boolean;
  onClose: () => void;
  onOpenReservation: (id: string) => void;
  onOpenInvoices?: () => void;
  onOpenServices?: (id: string) => void;
  onOpenCheckout?: () => void;
}

/**
 * The money of a stay on one calm surface, whatever way its booking pays. Covers decide what shows: an account per
 * room, or the group's stay beside the room's services. Only the room being looked at changes which accounts are open.
 */
export function ReservationFolioDialog({
  stay,
  timeZone,
  can,
  onClose,
  onOpenReservation,
  onOpenInvoices,
  onOpenServices,
  onOpenCheckout,
  ...props
}: ReservationFolioDialogProps) {
  const { t, message, intl } = useConsoleText();
  const contextQueryClient = useQueryClient();
  const getScope = useActiveScope(props.dependencies.getScope ?? (() => props.dependencies.sessionScope));
  const dependencies = {
    ...props.dependencies,
    queryClient: props.dependencies.queryClient ?? contextQueryClient,
    getScope,
  };
  const readable = can('billing.folio.read');
  const query = useQuery({
    ...stayFoliosQueryOptions(dependencies.client, dependencies.sessionScope, dependencies.accommodationId, stay),
    enabled: readable,
  });
  // A failed authorization or refetch never falls back to money from an older successful read.
  const data = readable && !query.isError ? query.data : undefined;
  const roomIds = data ? folioRoomIds(data) : [];
  const coveredRoomOf = useFolioRooms(dependencies, roomIds, can);
  const roomOf = (id: string) => (id === stay.id ? stay : coveredRoomOf(id));
  const [chosenRoom, setChosenRoom] = useState(stay.id);
  const [dialog, setDialog] = useState<{ action: FolioMoneyAction; folioId: string }>();
  const [statementId, setStatementId] = useState<string>();
  const [pending, setPending] = useState(false);
  const room = roomIds.includes(chosenRoom) ? chosenRoom : (roomIds[0] ?? stay.id);
  const { stay: stayAccount, service: serviceAccount } = data
    ? roomFolioAccounts(data, room)
    : { stay: null, service: null };
  const accounts = [stayAccount, serviceAccount].filter((account): account is Account => account !== null);
  const accountOf = (folioId: string) => data?.folios.find((account) => account.folio.id === folioId);
  const titleOf = (account: Account) => accountTitle(account, roomOf, t);
  const guest = managedReservationGuestLabel(stay).name ?? stay.code;
  const knownRooms = roomIds.flatMap((id) => roomOf(id) ?? []);
  const shownRooms = knownRooms.length > 0 ? knownRooms : [stay];
  const twoColumns = accounts.length > 1;
  const groupRooms = roomIds.length > 1;
  const open = accounts.some((account) => account.folio.status === 'OPEN');
  const roomPicker = (label: string): ReactNode =>
    groupRooms && (data?.folios.length ?? 0) > 1 ? (
      <CardActionsMenu
        label={t('Chọn phòng')}
        width={200}
        options={roomIds.map((id) => ({
          label: t('Phòng {0}', roomOf(id)?.roomCode ?? '—'),
          selected: id === room,
          onSelect: () => setChosenRoom(id),
        }))}
        trigger={({ expanded, controls, onPress }) => (
          <Button
            intent="link"
            alignSelf="flex-start"
            aria-haspopup="menu"
            aria-expanded={expanded}
            aria-controls={controls}
            onPress={onPress}
          >
            {label}
            <ChevronDown size={16} />
          </Button>
        )}
      />
    ) : (
      <AccountHeading>{label}</AccountHeading>
    );
  const column = (account: Account, heading?: ReactNode) => (
    <FolioAccount
      key={account.folio.id}
      folio={account.folio}
      heading={heading}
      listTitle={twoColumns ? undefined : t('Các khoản tiền')}
      lines={folioMoneyLines(account.folio, (id) => roomOf(id)?.checkIn).map((line) =>
        folioLineView(line, { account, accountOf, roomOf, timeZone, intl, t }),
      )}
      can={can}
      transferBelow={twoColumns}
      busy={pending || query.isFetching}
      cashNotice={
        <PendingServiceCashNotice
          account={account}
          roomLabel={(id) => t('Phòng {0}', roomOf(id)?.roomCode ?? '—')}
          onOpenServices={can('inventory.service_order.read') ? onOpenServices : undefined}
        />
      }
      onAction={(action) => setDialog({ action, folioId: account.folio.id })}
      onStatement={() => setStatementId(account.folio.id)}
      onInvoices={onOpenInvoices && can('einvoice.invoice.read') ? onOpenInvoices : undefined}
    />
  );
  const money = dialog && accountOf(dialog.folioId);
  const statement = statementId ? accountOf(statementId) : undefined;
  const lone = !twoColumns ? accounts[0] : undefined;
  return (
    <DesktopOverlay
      mode="dialog"
      wide
      showClose
      dismissOnBackdrop={false}
      closeDisabled={pending}
      title={guest}
      onClose={onClose}
      headerContent={
        <XStack gap={8} alignItems="center" flexWrap="wrap">
          {(roomIds.length > 0 ? roomIds : [stay.id]).map((id) => (
            <Button key={id} compactAction intent="ghost" onPress={() => onOpenReservation(id)}>
              {t('Phòng {0}', roomOf(id)?.roomCode ?? '—')}
              <ExternalLink size={14} color="$actionTextThemed" />
            </Button>
          ))}
          <Text muted fontSize={14}>
            {stayDates(shownRooms, intl, timeZone)}
          </Text>
          {data && (
            <StatusPill compact tone={open ? 'success' : 'neutral'}>
              {t(open ? 'Đang mở' : 'Đã đóng')}
            </StatusPill>
          )}
          {data && groupRooms && (
            <Text muted fontSize={14}>
              {groupPaymentModeOptions(message).find((mode) => mode.value === data.mode)?.title}
            </Text>
          )}
        </XStack>
      }
      footer={
        <>
          {lone && lone.folio.status === 'OPEN' && lone.folio.balance > 0 && can(folioActionPermissions.receivable) && (
            <Button
              intent="link"
              marginRight="auto"
              disabled={pending || query.isFetching || (lone.folio.pendingCashAmount ?? 0) > 0}
              onPress={() => setDialog({ action: 'receivable', folioId: lone.folio.id })}
            >
              <ArrowRight size={16} />
              {t('Chuyển cho bên khác trả')}
            </Button>
          )}
          {readable && (
            <Button intent="outline" disabled={query.isFetching} onPress={() => void query.refetch()}>
              <RefreshCw size={16} />
              {t('Làm mới')}
            </Button>
          )}
          <Button intent="outline" disabled={pending} onPress={onClose}>
            {t('Đóng')}
          </Button>
        </>
      }
    >
      {!readable && <Text muted>{t('Bạn không có quyền xem chi phí.')}</Text>}
      {readable && query.isPending && <Text muted>{t('Đang tải chi phí…')}</Text>}
      {data && stay.status === 'IN_HOUSE' && can('booking.stay.check_out') && (
        <FolioCheckoutNotice dependencies={dependencies} reservationId={stay.id} onOpenCheckout={onOpenCheckout} />
      )}
      {readable && query.isError && (
        <>
          <ToastNotice eventKey={query.error} action={{ label: t('Thử lại'), onPress: () => void query.refetch() }}>
            {message(requestError(query.error))}
          </ToastNotice>
          <LoadFailedState message={t('Chưa tải được chi phí.')} onRetry={() => void query.refetch()} />
        </>
      )}
      {data && lone && column(lone, groupRooms && data.folios.length > 1 ? roomPicker(titleOf(lone)) : undefined)}
      {data && twoColumns && stayAccount && serviceAccount && (
        <div className={styles.columns}>
          {column(stayAccount, <AccountHeading>{titleOf(stayAccount)}</AccountHeading>)}
          {column(serviceAccount, roomPicker(titleOf(serviceAccount)))}
        </div>
      )}
      {dialog && money && money.folio.status === 'OPEN' && can(folioActionPermissions[dialog.action]) && (
        <FolioMoneyDialog
          key={`${dialog.action}:${dialog.folioId}`}
          action={dialog.action}
          dependencies={dependencies}
          account={money}
          accountLabel={titleOf(money)}
          roomId={room}
          roomLabel={(id) => t('Phòng {0}', roomOf(id)?.roomCode ?? '—')}
          onClose={() => setDialog(undefined)}
          onPending={setPending}
          onOpenServices={can('inventory.service_order.read') ? onOpenServices : undefined}
          refreshing={query.isFetching}
        />
      )}
      {statement && data && (
        <FolioStatementDialog
          dependencies={dependencies}
          account={statement}
          accounts={data.folios}
          accountLabel={titleOf(statement)}
          roomOf={roomOf}
          heading={guest}
          details={[{ label: t('Khách'), value: guest }]}
          updatedAt={query.dataUpdatedAt}
          timeZone={timeZone}
          can={can}
          onClose={() => setStatementId(undefined)}
        />
      )}
    </DesktopOverlay>
  );
}

function AccountHeading({ children }: { children: string }) {
  return (
    <Text fontSize={16} fontWeight="600">
      {children}
    </Text>
  );
}
