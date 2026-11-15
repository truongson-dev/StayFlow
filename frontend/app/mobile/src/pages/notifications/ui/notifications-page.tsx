import type { Message } from '@repo/shared/i18n';
import { zonedTime } from '@repo/shared/lib';
import { ListLayout } from '@di/ui/list-layout.native';
import { Fragment, useEffect, useRef, useState } from 'react';
import { useInfiniteQuery, useMutation, useQuery } from '@tanstack/react-query';
import {
  ToastNotice,
  Bell,
  Button,
  CalendarClock,
  Check,
  Clipboard,
  Clock,
  DoorOpen,
  Info,
  Layers,
  Mail,
  MessageSquareText,
  MobileSubHeader,
  QrCode,
  RefreshCw,
  Ticket,
  UserRound,
  Wallet,
  FeedDateHeading,
  LoadFailedState,
  LoadingSkeleton,
  Stack,
  Text,
  XStack,
  ChevronRight,
  InteractionRow,
} from '../../../shared/mobile-ui';
import {
  MOBILE_EXCLUDED_NOTIFICATION_KINDS,
  notificationFeedQueryOptions,
  unreadNotificationCountQueryOptions,
  type Notification,
} from '@repo/entities/notification';
import {
  markAllNotificationsReadMutationOptions,
  type NotificationMutationDependencies,
} from '@repo/features/read-notification';
import { notificationDate } from '../lib/notification-date';
import { developmentNotifications } from '../lib/notification-preview';
import { notificationText } from '../lib/notification-text';
import { MobileListTabs } from '../../../widgets/mobile-list-tabs';
import { MobileEmptyCard } from '../../../widgets/mobile-empty-card';
import {
  developmentPreviewEnabled,
  isDevelopmentPreviewId,
  markText,
  useMobileIconFrame,
  useMobileText,
} from '../../../shared/lib';

const kindLabels = {
  TASK_AVAILABLE: markText('Công việc mới'),
  TASK_REMINDER: markText('Nhắc công việc'),
  TASK_PROCESSING_REMINDER: markText('Nhắc xử lý công việc'),
  TASK_PROCESSING_OVERDUE: markText('Công việc quá hạn xử lý'),
  TASK_ESCALATED: markText('Điều phối'),
  TASK_ASSIGNED: markText('Được phân công'),
  TASK_RESUMED: markText('Có thể tiếp tục dọn phòng'),
  CHANNEL_MESSAGE: markText('Tin nhắn'),
  PROCESS_BOTTLENECK: markText('Điểm nghẽn'),
  CHECKOUT_REQUESTED: markText('Trả phòng'),
  TASK_GUEST_MESSAGE: markText('Khách nhắn'),
  TASK_RELEASED: markText('Trả việc'),
  TASK_COMPLETED: markText('Hoàn tất'),
  WORK_SHIFT_ENDING: markText('Hết ca'),
  GUEST_QR_READY: markText('Mã QR khách'),
  SUPPORT_TICKET_REPLIED: markText('Ticket hỗ trợ'),
  SUPPORT_TICKET_STATUS_CHANGED: markText('Ticket hỗ trợ'),
  SUBSCRIPTION_EXPIRING: markText('Gói StayFlow'),
  DEBT_DUE: markText('Công nợ'),
} as const;
const kindIcons = {
  TASK_AVAILABLE: Clipboard,
  TASK_REMINDER: Clock,
  TASK_PROCESSING_REMINDER: Clock,
  TASK_PROCESSING_OVERDUE: Bell,
  TASK_ESCALATED: Bell,
  TASK_ASSIGNED: UserRound,
  TASK_RESUMED: UserRound,
  CHANNEL_MESSAGE: Mail,
  PROCESS_BOTTLENECK: Layers,
  CHECKOUT_REQUESTED: DoorOpen,
  TASK_RELEASED: RefreshCw,
  TASK_COMPLETED: Check,
  TASK_GUEST_MESSAGE: MessageSquareText,
  WORK_SHIFT_ENDING: CalendarClock,
  GUEST_QR_READY: QrCode,
  SUPPORT_TICKET_REPLIED: Ticket,
  SUPPORT_TICKET_STATUS_CHANGED: Ticket,
  SUBSCRIPTION_EXPIRING: CalendarClock,
  DEBT_DUE: Wallet,
} as const;

const tones = {
  operations: { surface: '$mobileIconSurface', foreground: '$actionTextThemed' },
  urgent: { surface: '$operationsWarningSurfaceThemed', foreground: '$actionWarningTextThemed' },
  system: { surface: '$operationsInactiveSurfaceThemed', foreground: '$mobileTextSecondary' },
} as const;
const kindTones: Record<keyof typeof kindLabels, keyof typeof tones> = {
  TASK_AVAILABLE: 'operations',
  TASK_REMINDER: 'urgent',
  TASK_PROCESSING_REMINDER: 'urgent',
  TASK_PROCESSING_OVERDUE: 'urgent',
  TASK_ESCALATED: 'urgent',
  TASK_ASSIGNED: 'operations',
  TASK_RESUMED: 'operations',
  CHANNEL_MESSAGE: 'operations',
  PROCESS_BOTTLENECK: 'urgent',
  CHECKOUT_REQUESTED: 'operations',
  TASK_RELEASED: 'urgent',
  TASK_COMPLETED: 'operations',
  TASK_GUEST_MESSAGE: 'operations',
  WORK_SHIFT_ENDING: 'system',
  GUEST_QR_READY: 'operations',
  SUPPORT_TICKET_REPLIED: 'system',
  SUPPORT_TICKET_STATUS_CHANGED: 'system',
  SUBSCRIPTION_EXPIRING: 'system',
  DEBT_DUE: 'urgent',
};

export function NotificationsPage({
  dependencies: d,
  onOpen,
  streamError,
  pushUnavailable,
  onRetryPush,
}: {
  dependencies: NotificationMutationDependencies;
  onOpen(notification: Notification): Promise<void>;
  streamError: Message | null;
  /** This device could not register for push; the inbox below still updates while the app is open. */
  pushUnavailable: boolean;
  onRetryPush(): void;
}) {
  const { t, locale, message, errorText, timeZone } = useMobileText();
  const iconFrames = {
    operations: useMobileIconFrame('actionTextThemed').darkFrame,
    urgent: useMobileIconFrame('actionWarningTextThemed').darkFrame,
    system: useMobileIconFrame('mobileTextSecondary').darkFrame,
  };
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [now, setNow] = useState(() => new Date());
  const [previewItems] = useState(() => developmentNotifications(new Date()));
  const [previewMode, setPreviewMode] = useState(false);
  const [previewReadIds, setPreviewReadIds] = useState<readonly string[]>([]);
  const [opening, setOpening] = useState(false);
  const selecting = useRef(false);
  const [openError, setOpenError] = useState<unknown>(null);
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60000);
    return () => clearInterval(timer);
  }, []);
  const query = useInfiniteQuery(
    notificationFeedQueryOptions(
      d.client,
      d.sessionScope,
      d.accommodationId,
      filter === 'unread',
      MOBILE_EXCLUDED_NOTIFICATION_KINDS,
    ),
  );
  const unread = useQuery(
    unreadNotificationCountQueryOptions(
      d.client,
      d.sessionScope,
      d.accommodationId,
      MOBILE_EXCLUDED_NOTIFICATION_KINDS,
    ),
  );
  const readAll = useMutation(markAllNotificationsReadMutationOptions(d, MOBILE_EXCLUDED_NOTIFICATION_KINDS));
  const serverItems = query.data?.pages.flatMap((page) => page.items) ?? [];
  useEffect(() => {
    if (!developmentPreviewEnabled || filter !== 'all' || !query.isSuccess) return;
    setPreviewMode(serverItems.length === 0);
  }, [filter, query.isSuccess, serverItems.length]);
  const usingPreview = developmentPreviewEnabled && previewMode;
  const effectivePreviewItems = previewItems.map((item) =>
    !item.readAt && previewReadIds.includes(item.id) ? { ...item, readAt: now.toISOString() } : item,
  );
  const items = usingPreview ? effectivePreviewItems.filter((item) => filter === 'all' || !item.readAt) : serverItems;
  const previewUnreadCount = effectivePreviewItems.filter((item) => !item.readAt).length;
  const unreadCount = usingPreview ? previewUnreadCount : unread.data?.count;
  const busy = opening || (!usingPreview && readAll.isPending);
  async function open(notification: Notification) {
    if (selecting.current || readAll.isPending) return;
    if (usingPreview && isDevelopmentPreviewId(notification.id)) {
      setPreviewReadIds((current) => (current.includes(notification.id) ? current : [...current, notification.id]));
      return;
    }
    selecting.current = true;
    setOpening(true);
    setOpenError(null);
    try {
      await onOpen(notification);
    } catch (error) {
      setOpenError(error);
    } finally {
      selecting.current = false;
      setOpening(false);
    }
  }
  const rows = items.map((item) => ({ item, date: notificationDate(item.createdAt, now, locale, timeZone, t) }));
  return (
    <Stack flex={1} minHeight={0} backgroundColor="$surfaceWhiteThemed">
      <Stack flexShrink={0} backgroundColor="$primary">
        <Stack paddingHorizontal="$lg" paddingTop={6}>
          <MobileSubHeader
            presentation="primary"
            title={t('Thông báo')}
            headingLevel={1}
            titleFontWeight="bold"
            titleFontSize={20}
            titleLineHeight={26}
            action={
              <Button
                intent="ghost"
                flexShrink={0}
                height={36}
                minHeight={36}
                gap={6}
                fontSize={14}
                color="$surfaceWhite"
                disabled={query.isFetching}
                accessibilityLabel={t('Làm mới')}
                onPress={() => void query.refetch()}
              >
                <RefreshCw size={16} color="$surfaceWhite" />
                <Text fontSize={14} lineHeight={20} color="$surfaceWhite">
                  {t('Làm mới')}
                </Text>
              </Button>
            }
          />
        </Stack>
        <MobileListTabs
          label={t('Thông báo')}
          value={filter}
          appearance="liquid"
          onPrimary
          onChange={(value) => setFilter(value as 'all' | 'unread')}
          items={[
            { value: 'all', label: t('Tất cả') },
            {
              value: 'unread',
              short: t('Chưa đọc'),
              label: unreadCount !== undefined ? t('Chưa đọc ({0})', unreadCount) : t('Chưa đọc'),
              count: unreadCount,
            },
          ]}
        />
      </Stack>
      <ListLayout padding={0} gap={0} resetKey={filter}>
        {pushUnavailable && (
          <XStack
            gap={10}
            paddingHorizontal="$lg"
            paddingVertical={12}
            alignItems="center"
            backgroundColor="$operationsInfoSurfaceThemed"
            role="status"
          >
            <Info size={20} color="$muted" />
            <Text flex={1} fontSize={14} lineHeight={20} color="$mobileTextSecondary">
              {t('Thiết bị này chưa nhận được thông báo đẩy. Thông báo mới vẫn hiện ở đây khi ứng dụng đang mở.')}
            </Text>
            <Button intent="ghost" onPress={onRetryPush}>
              {t('Thử lại')}
            </Button>
          </XStack>
        )}
        <Stack paddingHorizontal="$lg" gap={8}>
          {streamError && (
            <ToastNotice tone="error" eventKey={streamError}>
              {message(streamError)}
            </ToastNotice>
          )}
          {(Boolean(openError) || readAll.isError) && (
            <ToastNotice tone="error" eventKey={openError ?? readAll.error}>
              {errorText(openError ?? readAll.error)}
            </ToastNotice>
          )}
          {query.isPending && !usingPreview && <LoadingSkeleton />}
          {query.isError && (
            <ToastNotice
              tone="error"
              eventKey={query.error}
              action={{ label: t('Thử lại'), onPress: () => void query.refetch() }}
            >
              {errorText(query.error)}
            </ToastNotice>
          )}
          {query.isError && (
            <LoadFailedState message={t('Chưa tải được thông báo.')} onRetry={() => void query.refetch()} />
          )}
          {query.isSuccess && !items.length && (
            <Stack paddingVertical={12}>
              <MobileEmptyCard
                icon={<Bell size={22} color="$actionTextThemed" />}
                title={filter === 'unread' ? t('Không có thông báo chưa đọc.') : t('Chưa có thông báo.')}
                hint={
                  filter === 'unread'
                    ? t('Chuyển sang tab "Tất cả" để xem các thông báo đã đọc.')
                    : t('Thông báo mới về công việc và hoạt động sẽ hiển thị tại đây.')
                }
              />
            </Stack>
          )}
        </Stack>
        {!query.isError &&
          rows.map(({ item, date }, index) => {
            const text = notificationText(item, message);
            const Icon = kindIcons[item.kind];
            const toneName = kindTones[item.kind];
            const tone = tones[toneName];
            const darkFrame = iconFrames[toneName];
            const isUnread = !item.readAt;
            const time = zonedTime(item.createdAt, timeZone);
            return (
              <Fragment key={item.id}>
                {date.key !== rows[index - 1]?.date.key &&
                  (index === 0 ? (
                    <XStack
                      paddingHorizontal="$lg"
                      paddingTop={8}
                      paddingBottom={4}
                      gap={12}
                      alignItems="center"
                      justifyContent="space-between"
                    >
                      <Text
                        flex={1}
                        minWidth={0}
                        role="heading"
                        aria-level={2}
                        fontSize={14}
                        lineHeight={20}
                        fontWeight="500"
                        color="$feedSecondary"
                      >
                        {date.group}
                      </Text>
                      <Button
                        intent="ghost"
                        height={36}
                        minHeight={36}
                        paddingHorizontal={8}
                        fontSize={14}
                        flexShrink={0}
                        disabled={busy || !unreadCount}
                        onPress={() =>
                          usingPreview
                            ? setPreviewReadIds(previewItems.filter((item) => !item.readAt).map((item) => item.id))
                            : readAll.mutate()
                        }
                      >
                        {t('Đọc tất cả')}
                      </Button>
                    </XStack>
                  ) : (
                    <FeedDateHeading>{date.group}</FeedDateHeading>
                  ))}
                <InteractionRow
                  borderRadius={0}
                  paddingHorizontal="$lg"
                  paddingVertical={12}
                  backgroundColor={isUnread ? '$operationsSelectionSurfaceThemed' : '$surfaceWhiteThemed'}
                  borderWidth={0}
                  borderBottomWidth={1}
                  borderColor="$operationsCardBorderThemed"
                  gap={10}
                  alignItems="flex-start"
                  disabled={busy}
                  accessibilityLabel={t('Mở: {0}', text.title)}
                  onPress={() => void open(item)}
                >
                  <Stack
                    width={32}
                    height={32}
                    flexShrink={0}
                    borderRadius="$circle"
                    backgroundColor={tone.surface}
                    alignItems="center"
                    justifyContent="center"
                    $theme-dark={darkFrame}
                  >
                    <Icon size={16} strokeWidth={1.7} color={tone.foreground} />
                  </Stack>
                  <Stack flex={1} minWidth={0} gap={4}>
                    <XStack gap={8} alignItems="flex-start">
                      {isUnread && (
                        <Stack
                          width={6}
                          height={6}
                          marginTop={8}
                          borderRadius="$circle"
                          backgroundColor="$primary"
                          flexShrink={0}
                        />
                      )}
                      <Text
                        flex={1}
                        minWidth={0}
                        textAlign="left"
                        color="$mobileTextPrimary"
                        fontSize={15}
                        lineHeight={22}
                        fontWeight="bold"
                      >
                        {text.title}
                      </Text>
                      <Text flexShrink={0} paddingTop={2} color="$mobileTextSecondary" fontSize={12} lineHeight={18}>
                        {time}
                      </Text>
                    </XStack>
                    <Text textAlign="left" color="$mobileTextSecondary" fontSize={14} lineHeight={20}>
                      {text.body}
                    </Text>
                    <Text textAlign="left" color="$mobileTextSecondary" fontSize={12} lineHeight={18}>
                      {t(kindLabels[item.kind])}
                    </Text>
                  </Stack>
                  <Stack height={32} justifyContent="center" flexShrink={0}>
                    <ChevronRight size={16} color="$feedMeta" />
                  </Stack>
                </InteractionRow>
              </Fragment>
            );
          })}
        {query.hasNextPage && (
          <Stack padding="$lg">
            <Button
              intent="ghost"
              alignSelf="center"
              height={36}
              fontSize={13}
              disabled={query.isFetchingNextPage}
              onPress={() => void query.fetchNextPage()}
            >
              {query.isFetchingNextPage ? t('Đang tải…') : t('Xem thêm thông báo')}
            </Button>
          </Stack>
        )}
      </ListLayout>
    </Stack>
  );
}
