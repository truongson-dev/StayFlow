import { useCallback, useEffect, useRef, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { MessageSquareText, MobileTabBar, ToastNotice, Package, LogOut, Text, YStack } from '@di/ui';
import {
  createGuestMessageTracker,
  guestMessageUpdatesQueryOptions,
  type GuestMessageNotice,
} from '@repo/features/track-guest-messages';
import { useDocumentVisible, observeGuestPushOpen } from '@/shared/platform';
import { acknowledgeGuestMessagesMutationOptions } from '@repo/features/manage-guest-web-push';
import { resolveGuestPushNotification, type GuestPushTarget } from '@repo/entities/notification';
import { guestCheckoutStatusQueryOptions } from '@repo/entities/booking';
import { guestCheckoutFailure, requestGuestCheckoutMutationOptions } from '@repo/features/request-guest-checkout';
import type { GuestCart } from '@repo/features/place-guest-order';
import { GuestCheckout } from '@/widgets/guest-checkout';
import { GuestMinimart, type GuestMinimartDependencies } from '@/widgets/guest-minimart';
import {
  GuestConversation,
  RequestForm,
  RequestList,
  RequestDetail,
  type RequestFormProcess,
  type RequestSubmission,
  type GuestRequestDependencies,
  type DownloadMessageAttachment,
  type LoadMessageAttachment,
  type SubscribeTaskChannel,
  type RequestChatDraft,
} from '@/widgets/guest-requests';
import { describeRequestError, useGuestText } from '@/shared/lib';

export function GuestServicePage({
  dependencies,
  minimart,
  submission,
  requestProcess,
  reservationId,
  downloadAttachment,
  loadAttachment,
  subscribeChannel,
  onCheckoutConfirmShown,
  onCheckoutConfirmDismissed,
}: {
  submission: RequestSubmission;
  /** What the request form tells the process case of the request: shown, begun, back. */
  requestProcess: RequestFormProcess;
  dependencies: GuestRequestDependencies;
  /** Null for a hotel on an external PMS: no money runs through StayFlow there, so it has no shop to mount. */
  minimart: GuestMinimartDependencies | null;
  reservationId: string;
  downloadAttachment: DownloadMessageAttachment;
  loadAttachment: LoadMessageAttachment;
  subscribeChannel: SubscribeTaskChannel;
  /** The guest opened the checkout confirmation: the stay's checkout process begins. */
  onCheckoutConfirmShown?: () => void;
  /** The guest left that confirmation without confirming: the stay's checkout attempt ends. */
  onCheckoutConfirmDismissed?: () => void;
}) {
  const { t } = useGuestText();
  const [pushTarget, setPushTarget] = useState<GuestPushTarget | null>(null);
  const [pushOpenFailed, setPushOpenFailed] = useState(false);
  const acknowledgedPush = useRef(new Set<string>());
  useEffect(() => {
    let active = true;
    const stop = observeGuestPushOpen((id) => {
      void resolveGuestPushNotification(dependencies.client, id)
        .then((target) => {
          if (active) setPushTarget(target);
        })
        .catch(() => {
          if (active) setPushOpenFailed(true);
        });
    });
    return () => {
      active = false;
      stop();
    };
  }, [dependencies.client]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedTab, setTab] = useState<'service' | 'minimart' | 'checkout'>('service');
  // A session recheck takes the shop away, even while open, when the hotel moves to an external PMS during the stay.
  const tab = selectedTab === 'minimart' && !minimart ? 'service' : selectedTab;
  const [serviceScreen, setServiceScreen] = useState<'home' | 'request'>('home');
  const [serviceListRevision, setServiceListRevision] = useState(0);
  const checkoutStatus = useQuery({ ...guestCheckoutStatusQueryOptions(dependencies), refetchInterval: 15000 });
  const [tracker] = useState(() => createGuestMessageTracker());
  const documentVisible = useDocumentVisible();
  const acknowledgePush = useMutation(acknowledgeGuestMessagesMutationOptions(dependencies.client));
  const updates = useQuery({
    ...guestMessageUpdatesQueryOptions(dependencies, tracker, checkoutStatus.data?.chat?.channelId),
    enabled: !checkoutStatus.isPending,
    refetchInterval: documentVisible ? 5000 : false,
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
  });
  useEffect(() => {
    if (!documentVisible) return;
    const ids = (updates.data?.observedStaffMessageIds ?? []).filter((id) => !acknowledgedPush.current.has(id));
    if (!ids.length) return;
    void acknowledgePush
      .mutateAsync(ids)
      .then(() => ids.forEach((id) => acknowledgedPush.current.add(id)))
      .catch(() => undefined);
  }, [documentVisible, updates.dataUpdatedAt, dependencies.client]);
  const [, redrawNotices] = useState(0);
  const [reading, setReading] = useState<{ channelId: string; messageIds: readonly string[] } | null>(null);
  const visibleChannel = reading?.channelId;
  const dismissedNotices = useRef(new Set<string>());
  const [, redrawDismissed] = useState(0);
  const [serviceChatRevision, setServiceChatRevision] = useState(0);
  const [checkoutChatRevision, setCheckoutChatRevision] = useState(0);
  const reportVisibility = useCallback((id: string, visible: boolean, messageIds: readonly string[] = []) => {
    setReading((current) => (visible ? { channelId: id, messageIds } : current?.channelId === id ? null : current));
  }, []);
  useEffect(() => {
    if (
      documentVisible &&
      reading &&
      tracker
        .snapshot()
        .unread.some(
          (notice) => notice.channelId === reading.channelId && reading.messageIds.includes(notice.messageId),
        )
    ) {
      tracker.acknowledge(reading.channelId);
      redrawNotices((n) => n + 1);
    }
  }, [tracker, reading, documentVisible, updates.dataUpdatedAt]);
  const notices = tracker
    .snapshot()
    .unread.filter(
      (notice) =>
        !(documentVisible && notice.channelId === visibleChannel && reading?.messageIds.includes(notice.messageId)),
    );
  const latestNotice = notices.at(-1);
  const serviceCount = notices.filter((notice) => notice.taskId).reduce((sum, notice) => sum + notice.count, 0);
  const checkoutCount = notices
    .filter((notice) => notice.checkoutReservationId === reservationId)
    .reduce((sum, notice) => sum + notice.count, 0);
  const unreadTasks = Object.fromEntries(
    notices.filter((notice) => notice.taskId).map((notice) => [notice.taskId!, notice.count]),
  );
  const viewServices = useCallback(() => {
    setServiceChatRevision(0);
    setSelectedId(null);
    setServiceScreen('home');
    setTab('service');
    // Return to the newest requests even if the guest previously browsed history or another page.
    setServiceListRevision((revision) => revision + 1);
  }, []);
  // Held here so the cart survives switching tabs and opening a request.
  const [cart, setCart] = useState<GuestCart>({});
  const [orderInFlight, setOrderPending] = useState(false);
  const orderPending = Boolean(minimart) && orderInFlight;
  const [chatPending, setChatPending] = useState(false);
  // The session-keyed GuestService parent remounts this page for another stay.
  // Chat drafts live only in this page's memory and survive closing/reopening a request.
  const chatDrafts = useRef(new Map<string, RequestChatDraft>());
  useEffect(() => {
    const drafts = chatDrafts.current;
    return () => drafts.clear();
  }, []);
  // Held here so the outcome survives switching tabs and opening a request.
  // The started checkout is read back so its state survives a reload, including one reception started.

  const checkout = useMutation(requestGuestCheckoutMutationOptions(dependencies));
  const checkoutUnavailable = checkoutStatus.isError && guestCheckoutFailure(checkoutStatus.error) === 'unavailable';
  const navigationLocked =
    submission.pending || orderPending || chatPending || checkout.isPending || Boolean(submission.createdId);
  const openNotice = (notice: GuestMessageNotice) => {
    if (navigationLocked) return;
    if (notice.taskId) {
      setSelectedId(notice.taskId);
      setTab('service');
      setServiceChatRevision((n) => n + 1);
    } else if (
      notice.checkoutReservationId === reservationId &&
      checkoutStatus.data?.chat?.channelId === notice.channelId
    ) {
      setTab('checkout');
      setCheckoutChatRevision((n) => n + 1);
    }
  };
  useEffect(() => {
    if (!pushTarget || navigationLocked) return;
    if (pushTarget.taskId) {
      setServiceScreen('home');
      setSelectedId(pushTarget.taskId);
      setTab('service');
      setServiceChatRevision((n) => n + 1);
      setPushTarget(null);
    } else if (pushTarget.checkoutReservationId === reservationId) {
      if (checkoutStatus.isPending) return;
      if (checkoutStatus.data?.chat?.channelId === pushTarget.channelId) {
        setTab('checkout');
        setCheckoutChatRevision((n) => n + 1);
        setPushTarget(null);
      } else {
        let active = true;
        void checkoutStatus.refetch().then((result) => {
          if (!active) return;
          if (result.data?.chat?.channelId === pushTarget.channelId) {
            setTab('checkout');
            setCheckoutChatRevision((n) => n + 1);
          } else setPushOpenFailed(true);
          setPushTarget(null);
        });
        return () => {
          active = false;
        };
      }
    } else {
      setPushTarget(null);
      setPushOpenFailed(true);
    }
  }, [pushTarget, navigationLocked, reservationId, checkoutStatus.data, checkoutStatus.isPending]);
  const requestDetail = selectedId ? (
    <RequestDetail
      key={selectedId}
      dependencies={dependencies}
      taskId={selectedId}
      unreadCount={unreadTasks[selectedId] ?? 0}
      reservationId={reservationId}
      onClose={() => {
        if (!chatPending) {
          setSelectedId(null);
          setServiceChatRevision(0);
        }
      }}
      downloadAttachment={downloadAttachment}
      loadAttachment={loadAttachment}
      subscribeChannel={subscribeChannel}
      active={tab === 'service'}
      initialChatDraft={chatDrafts.current.get(selectedId)}
      onChatDraftChange={(draft) => {
        chatDrafts.current.set(selectedId, draft);
      }}
      onChatPendingChange={setChatPending}
      onVisibilityChange={reportVisibility}
      openChatRevision={serviceChatRevision}
    />
  ) : null;
  return (
    <YStack id="guest-service-entry" flex={1} minHeight={0}>
      {pushOpenFailed && (
        <ToastNotice tone="info" onDismiss={() => setPushOpenFailed(false)}>
          {t('Cuộc trao đổi này không còn khả dụng trong phiên lưu trú hiện tại.')}
        </ToastNotice>
      )}
      {latestNotice &&
        !dismissedNotices.current.has(latestNotice.messageId) &&
        latestNotice.channelId !== visibleChannel &&
        documentVisible &&
        !navigationLocked && (
          <ToastNotice
            tone="info"
            duration={8000}
            onDismiss={() => {
              dismissedNotices.current.add(latestNotice.messageId);
              redrawDismissed((n) => n + 1);
            }}
            eventKey={latestNotice.messageId}
            action={{ label: t('Xem trao đổi'), onPress: () => openNotice(latestNotice) }}
          >
            {t('Bạn có tin nhắn mới từ nhân viên.')}
          </ToastNotice>
        )}
      {/* Keep ordering intent and callbacks alive across tab changes, including failed-response retries. */}
      {minimart && (
        <YStack
          id="guest-panel-store"
          role="tabpanel"
          aria-labelledby="guest-tab-store"
          flex={1}
          minHeight={0}
          display={tab === 'minimart' ? 'flex' : 'none'}
        >
          <GuestMinimart
            dependencies={minimart}
            cart={cart}
            onCartChange={setCart}
            onPending={setOrderPending}
            onViewServices={viewServices}
            active={tab === 'minimart'}
          />
        </YStack>
      )}
      <YStack
        id="guest-panel-services"
        role="tabpanel"
        aria-labelledby="guest-tab-services"
        flex={1}
        minHeight={0}
        display={tab === 'service' ? 'flex' : 'none'}
      >
        <YStack flex={1} minHeight={0} display={selectedId ? 'flex' : 'none'}>
          {requestDetail}
        </YStack>
        <YStack flex={1} minHeight={0} padding="$md" gap="$sm" display={selectedId ? 'none' : 'flex'}>
          <YStack flex={1} minHeight={0} display={serviceScreen === 'request' ? 'flex' : 'none'}>
            <RequestForm
              submission={submission}
              process={requestProcess}
              active={tab === 'service' && !selectedId && serviceScreen === 'request'}
              onBackToServices={() => setServiceScreen('home')}
              onCreated={(id) => {
                setServiceChatRevision(0);
                submission.reset();
                setServiceScreen('home');
                setTab('service');
                setSelectedId(id);
              }}
            />
          </YStack>
          <YStack flex={1} minHeight={0} display={serviceScreen === 'home' ? 'flex' : 'none'}>
            <RequestList
              key={serviceListRevision}
              compact
              onCreate={() => setServiceScreen('request')}
              active={tab === 'service' && !selectedId && serviceScreen === 'home'}
              dependencies={dependencies}
              unreadTasks={unreadTasks}
              onOpen={(id) => {
                setServiceChatRevision(0);
                setSelectedId(id);
              }}
            />
          </YStack>
        </YStack>
      </YStack>
      <YStack
        id="guest-panel-checkout"
        role="tabpanel"
        aria-labelledby="guest-tab-checkout"
        flex={1}
        minHeight={0}
        padding="$md"
        gap="$md"
        display={tab === 'checkout' ? 'flex' : 'none'}
      >
        <Text role="heading" aria-level={1} fontSize={22} lineHeight={28} fontWeight="700">
          {t('Trả phòng')}
        </Text>
        <GuestCheckout
          active={tab === 'checkout'}
          openChatRevision={checkoutChatRevision}
          status={checkoutStatus.data}
          renderConversation={(active) =>
            checkoutStatus.data?.chat ? (
              <GuestConversation
                key={checkoutStatus.data.chat.channelId}
                dependencies={dependencies}
                channelId={checkoutStatus.data.chat.channelId}
                channelActive={!checkoutStatus.data.chat.readOnly}
                assigned
                visible={active}
                loadAttachment={loadAttachment}
                downloadAttachment={downloadAttachment}
                subscribeChannel={subscribeChannel}
                initialChatDraft={chatDrafts.current.get(`checkout:${checkoutStatus.data.chat.channelId}`)}
                onChatDraftChange={(draft) => {
                  const channelId = checkoutStatus.data?.chat?.channelId;
                  if (channelId) chatDrafts.current.set(`checkout:${channelId}`, draft);
                }}
                onChatPendingChange={setChatPending}
                onVisibilityChange={reportVisibility}
              />
            ) : null
          }
          checkout={{
            loading: checkoutStatus.isPending,
            readError: checkoutStatus.isError && !checkoutUnavailable,
            refresh: () => {
              void checkoutStatus.refetch();
            },
            pending: checkout.isPending,
            requested: Boolean(checkoutStatus.data),
            byReception: checkoutStatus.data?.triggerSource === 'RECEPTION',
            failure: checkoutUnavailable
              ? 'unavailable'
              : checkout.isError
                ? guestCheckoutFailure(checkout.error)
                : null,
            detail: checkout.isError ? describeRequestError(checkout.error) : null,
            request: () => checkout.mutate(undefined),
            confirmShown: onCheckoutConfirmShown,
            confirmDismissed: onCheckoutConfirmDismissed,
          }}
        />
      </YStack>
      <MobileTabBar
        label={t('Dịch vụ tại phòng')}
        value={tab}
        disabled={
          submission.pending || orderPending || chatPending || checkout.isPending || Boolean(submission.createdId)
        }
        onValueChange={setTab}
        options={[
          {
            value: 'service',
            count: serviceCount,
            label: t('Dịch vụ'),
            icon: MessageSquareText,
            id: 'guest-tab-services',
            panelId: 'guest-panel-services',
          },
          ...(minimart
            ? [
                {
                  value: 'minimart' as const,
                  label: t('Cửa hàng'),
                  icon: Package,
                  id: 'guest-tab-store',
                  panelId: 'guest-panel-store',
                },
              ]
            : []),
          {
            value: 'checkout',
            count: checkoutCount,
            label: t('Trả phòng'),
            icon: LogOut,
            id: 'guest-tab-checkout',
            panelId: 'guest-panel-checkout',
          },
        ]}
      />
    </YStack>
  );
}
