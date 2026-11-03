import { useEffect, useId, useState, type ReactNode } from 'react';
import type { GuestCheckoutStatus } from '@repo/entities/booking';
import { CheckoutDetail } from './checkout-detail';
import { Button, Card, CheckCircle, Spinner, Text, XStack, YStack } from '@di/ui';
import { CheckinJourneyIllustration } from '@di/ui/checkin-journey.web';
import { ContentDialog } from '@di/ui/option-dialog.web';
import { ServiceStateIllustration } from '@di/ui/service-state.web';
import type { GuestCheckoutFailure } from '@repo/features/request-guest-checkout';
import type { Message } from '@repo/shared/i18n';
import { useGuestText } from '@/shared/lib';
import { useGuestViewport } from '@/shared/platform';

export interface GuestCheckoutRequest {
  loading?: boolean;
  readError?: boolean;
  refresh?: () => void;
  pending: boolean;
  requested: boolean;
  /** Reception started the checkout itself, so the guest did not ask. */
  byReception: boolean;
  failure: GuestCheckoutFailure | null;
  /** Copy for a specific backend rejection, if any. */
  detail: Message | null;
  request: () => void;
  /** The confirmation dialog was opened. */
  confirmShown?: () => void;
  /** The dialog was left without confirming (Hủy, close, back, or the screen went away). Not called once the guest confirmed. */
  confirmDismissed?: () => void;
}

/**
 * Asks reception to check the stay out after a confirmation. A stay that is not a StayFlow booking cannot ask, so the
 * action gives way to a pointer to reception.
 */
export function GuestCheckout({
  checkout,
  active = true,
  status,
  renderConversation,
  openChatRevision = 0,
}: {
  checkout: GuestCheckoutRequest;
  active?: boolean;
  status?: GuestCheckoutStatus | null;
  renderConversation?: (active: boolean) => ReactNode;
  openChatRevision?: number;
}) {
  const { t, message } = useGuestText();
  const viewport = useGuestViewport();
  const [confirming, setConfirming] = useState(false);
  const cancelId = useId();
  const dismiss = () => {
    setConfirming(false);
    checkout.confirmDismissed?.();
  };
  useEffect(() => {
    if (
      confirming &&
      !checkout.pending &&
      (!active ||
        checkout.loading ||
        checkout.readError ||
        checkout.requested ||
        checkout.failure === 'closed' ||
        checkout.failure === 'unavailable')
    ) {
      // A confirmed request closes the dialog too, but it is not a dismissal: the case goes on.
      if (checkout.requested) setConfirming(false);
      else dismiss();
    }
  }, [
    confirming,
    active,
    checkout.pending,
    checkout.loading,
    checkout.readError,
    checkout.requested,
    checkout.failure,
  ]);

  if (checkout.requested && status)
    return (
      <CheckoutDetail
        status={status}
        active={active}
        readError={checkout.readError}
        refresh={checkout.refresh}
        renderConversation={renderConversation}
        openChatRevision={openChatRevision}
      />
    );

  return (
    <YStack flex={1} minHeight={0} gap="$md" justifyContent="flex-start">
      <Card padding={16} gap={12} backgroundColor="$subtle" flexShrink={0}>
        {(!checkout.requested || !checkout.readError || viewport.height >= 700) && (
          <YStack alignItems="center" maxWidth={280} width="100%" alignSelf="center" aria-hidden>
            {checkout.requested ? (
              <ServiceStateIllustration kind="request" compact={viewport.height < 700} />
            ) : (
              <CheckinJourneyIllustration compact={viewport.height < 700} />
            )}
          </YStack>
        )}
        {checkout.requested ? (
          <XStack gap={8} alignItems="flex-start">
            <CheckCircle size={20} color="$actionTextThemed" aria-hidden />
            <Text role="status" fontWeight="600" flex={1} minWidth={0}>
              {checkout.byReception
                ? t('Lễ tân đang làm thủ tục trả phòng cho bạn.')
                : t('Đã gửi yêu cầu trả phòng. Lễ tân sẽ kiểm tra phòng và hoàn tất thủ tục cho bạn.')}
            </Text>
          </XStack>
        ) : checkout.failure === 'unavailable' ? (
          <Text muted>{t('Khi muốn trả phòng, vui lòng liên hệ lễ tân.')}</Text>
        ) : checkout.loading ? (
          <XStack gap={8} alignItems="center">
            <Spinner aria-label={t('Đang tải trạng thái trả phòng…')} />
            <Text role="status" flex={1}>
              {t('Đang tải trạng thái trả phòng…')}
            </Text>
          </XStack>
        ) : checkout.readError ? (
          <YStack gap={12}>
            <Text role="status" muted>
              {t('Chưa đọc được trạng thái trả phòng. Vui lòng thử lại.')}
            </Text>
            {checkout.refresh && (
              <Button intent="outline" onPress={checkout.refresh}>
                {t('Thử lại')}
              </Button>
            )}
          </YStack>
        ) : checkout.failure === 'closed' ? (
          <Text role="alert" color="$actionDangerTextThemed">
            {t('Lưu trú này hiện không thể yêu cầu trả phòng. Vui lòng liên hệ lễ tân.')}
          </Text>
        ) : (
          <YStack gap="$md">
            <Text muted>{t('Báo lễ tân khi bạn sẵn sàng rời khách sạn.')}</Text>
            <Button
              aria-haspopup="dialog"
              onPress={() => {
                setConfirming(true);
                checkout.confirmShown?.();
              }}
            >
              {t('Yêu cầu trả phòng')}
            </Button>
          </YStack>
        )}
        {checkout.requested && checkout.readError && (
          <YStack gap="$sm">
            <Text variant="caption" muted>
              {t('Chưa đọc được trạng thái trả phòng. Vui lòng thử lại.')}
            </Text>
            {checkout.refresh && (
              <Button intent="outline" onPress={checkout.refresh}>
                {t('Thử lại')}
              </Button>
            )}
          </YStack>
        )}
      </Card>
      {active && confirming && !checkout.requested && checkout.failure !== 'closed' && (
        <ContentDialog
          title={t('Trả phòng')}
          closeLabel={t('Hủy')}
          closePlacement="header"
          closeDisabled={checkout.pending}
          initialFocusId={cancelId}
          onClose={() => {
            if (!checkout.pending) dismiss();
          }}
        >
          <Text>{t('Bạn muốn trả phòng? Lễ tân sẽ được báo để kiểm tra phòng và thanh toán.')}</Text>
          {checkout.failure === 'retry' && (
            <Text role="alert" color="$actionDangerTextThemed">
              {checkout.detail
                ? message(checkout.detail)
                : t('Chưa gửi được yêu cầu trả phòng. Vui lòng kiểm tra kết nối và thử lại.')}
            </Text>
          )}
          {/* The guest app is a phone column: full-width buttons stack, the confirming action first. */}
          <YStack gap="$sm">
            <Button disabled={checkout.pending} onPress={checkout.request}>
              {checkout.pending ? t('Đang gửi…') : t('Xác nhận trả phòng')}
            </Button>
            <Button id={cancelId} intent="outline" disabled={checkout.pending} onPress={dismiss}>
              {t('Hủy')}
            </Button>
          </YStack>
        </ContentDialog>
      )}
    </YStack>
  );
}
