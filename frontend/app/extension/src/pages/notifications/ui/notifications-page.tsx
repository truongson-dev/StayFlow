import { translateUi } from '@/shared/lib';
import { Fragment, useEffect, useRef, useState } from 'react';
import { notificationDate } from '../lib/notification-date';
import { notificationText } from '../lib/notification-text';
import { selectNotification } from '../model/notification-selection';
import { useInfiniteQuery, useMutation, useQuery } from '@tanstack/react-query';
import {
  Bell,
  Button,
  CalendarClock,
  Check,
  Clipboard,
  Clock,
  DoorOpen,
  Layers,
  Mail,
  MessageSquareText,
  QrCode,
  RefreshCw,
  Ticket,
  UserRound,
  Wallet,
  FeedFilters,
  FeedDateHeading,
  FeedItem,
  YStack,
} from '@di/ui';
import {
  notificationFeedQueryOptions,
  EXTENSION_EXCLUDED_NOTIFICATION_KINDS,
  unreadNotificationCountQueryOptions,
  type Notification,
} from '@repo/entities/notification';
import { accommodationQueryOptions, accommodationTimeZone } from '@repo/entities/property';
import {
  markNotificationReadMutationOptions,
  markAllNotificationsReadMutationOptions,
  type NotificationMutationDependencies,
} from '@repo/features/read-notification';
import { OperationError, QueryFeedback } from '@/widgets/operation-feedback';
import { getUiDateLocale, useUiLanguage } from '@/shared/lib';

const kindLabels = {
  TASK_AVAILABLE: 'Công việc mới',
  TASK_REMINDER: 'Nhắc công việc',
  TASK_PROCESSING_REMINDER: 'Nhắc xử lý công việc',
  TASK_PROCESSING_OVERDUE: 'Công việc quá hạn xử lý',
  TASK_ESCALATED: 'Điều phối',
  TASK_ASSIGNED: 'Được phân công',
  TASK_RESUMED: 'Có thể tiếp tục dọn phòng',
  CHANNEL_MESSAGE: 'Tin nhắn',
  PROCESS_BOTTLENECK: 'Điểm nghẽn',
  CHECKOUT_REQUESTED: 'Trả phòng',
  TASK_GUEST_MESSAGE: 'Khách nhắn',
  TASK_RELEASED: 'Trả việc',
  TASK_COMPLETED: 'Hoàn tất',
  WORK_SHIFT_ENDING: 'Hết ca',
  GUEST_QR_READY: 'Mã QR khách',
  SUPPORT_TICKET_REPLIED: 'Ticket hỗ trợ',
  SUPPORT_TICKET_STATUS_CHANGED: 'Ticket hỗ trợ',
  SUBSCRIPTION_EXPIRING: 'Gói StayFlow',
  DEBT_DUE: 'Công nợ',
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

export function NotificationsPage({
  dependencies: d,
  onOpen,
}: {
  dependencies: NotificationMutationDependencies;
  onOpen(notification: Notification): void;
}) {
  useUiLanguage();
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [now, setNow] = useState(() => new Date());
  // The hotel clock: the shell reads the accommodation when the role may; this only observes that cached read.
  const timeZone = accommodationTimeZone(
    useQuery({ ...accommodationQueryOptions(d.client, d.sessionScope, d.accommodationId), enabled: false }).data,
  );
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(timer);
  }, []);
  const mounted = useRef(true);
  const selection = useRef(false);
  const context = useRef(d);
  context.current = d;
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  // Phone-only hand-overs are neither listed, counted nor read here, so the phone still pops the guest QR; an Owner's
  // ticket notices stay for the Console.
  const feed = useInfiniteQuery(
    notificationFeedQueryOptions(
      d.client,
      d.sessionScope,
      d.accommodationId,
      filter === 'unread',
      EXTENSION_EXCLUDED_NOTIFICATION_KINDS,
    ),
  );
  const unread = useQuery(
    unreadNotificationCountQueryOptions(
      d.client,
      d.sessionScope,
      d.accommodationId,
      EXTENSION_EXCLUDED_NOTIFICATION_KINDS,
    ),
  );
  const all = useMutation(markAllNotificationsReadMutationOptions(d, EXTENSION_EXCLUDED_NOTIFICATION_KINDS));
  const read = useMutation(markNotificationReadMutationOptions(d));
  async function open(item: Notification) {
    if (selection.current) return;
    selection.current = true;
    const scope = d.sessionScope;
    const accommodationId = d.accommodationId;
    try {
      await selectNotification(
        item,
        (id) => read.mutateAsync(id),
        () =>
          mounted.current &&
          context.current.sessionScope === scope &&
          context.current.accommodationId === accommodationId,
        onOpen,
      );
    } catch {
      /* The read mutation renders its error and leaves the inbox open. */
    } finally {
      selection.current = false;
    }
  }
  const items = feed.data?.pages.flatMap((page) => page.items) ?? [];
  const rows = items.map((item) => ({
    item,
    date: notificationDate(item.createdAt, now, getUiDateLocale(), timeZone),
  }));
  return (
    <YStack flex={1} minHeight={0}>
      <FeedFilters<'all' | 'unread'>
        label={translateUi('Thông báo')}
        value={filter}
        onChange={setFilter}
        action={
          <Button
            intent="ghost"
            minWidth={0}
            paddingHorizontal="$sm"
            disabled={all.isPending || read.isPending || !unread.data?.count}
            onPress={() => all.mutate()}
          >
            {translateUi('Đọc tất cả')}
          </Button>
        }
        options={[
          { value: 'all', label: translateUi('Tất cả') },
          {
            value: 'unread',
            label: unread.data ? translateUi('Chưa đọc ({0})', unread.data.count) : translateUi('Chưa đọc'),
          },
        ]}
      />
      <YStack
        flex={1}
        minHeight={0}
        paddingHorizontal={12}
        paddingTop={8}
        paddingBottom={16}
        style={{ overflowY: 'auto' }}
      >
        <YStack paddingHorizontal="$lg" flexGrow={feed.isSuccess && items.length === 0 ? 1 : 0} flexShrink={0}>
          <OperationError error={all.error ?? read.error} />
          <QueryFeedback
            pending={feed.isPending}
            error={feed.error}
            failed={translateUi('Chưa tải được thông báo.')}
            empty={feed.isSuccess && items.length === 0}
            emptyKind="notifications"
            emptyTitle={translateUi('Bạn đã xem hết thông báo')}
            emptyMessage={translateUi('Thông báo mới sẽ xuất hiện tại đây khi có cập nhật.')}
            onRetry={() => void feed.refetch()}
          />
        </YStack>
        {!feed.isError &&
          rows.map(({ item, date }, index) => {
            const Icon = kindIcons[item.kind];
            const text = notificationText(item);
            return (
              <Fragment key={item.id}>
                {date.key !== rows[index - 1]?.date.key && <FeedDateHeading>{translateUi(date.group)}</FeedDateHeading>}
                <FeedItem
                  title={text.title}
                  description={text.body}
                  metadata={`${translateUi(kindLabels[item.kind])} · ${date.time}`}
                  icon={<Icon size={24} color={item.readAt ? '$feedSecondary' : '$primary'} />}
                  unread={!item.readAt}
                  openLabel={translateUi('Mở: {0}', text.title)}
                  disabled={all.isPending || read.isPending}
                  onOpen={() => void open(item)}
                />
              </Fragment>
            );
          })}
        {feed.hasNextPage && (
          <YStack padding="$lg">
            <Button intent="outline" disabled={feed.isFetchingNextPage} onPress={() => void feed.fetchNextPage()}>
              {feed.isFetchingNextPage ? translateUi('Đang tải…') : translateUi('Xem thêm thông báo')}
            </Button>
          </YStack>
        )}
      </YStack>
    </YStack>
  );
}
