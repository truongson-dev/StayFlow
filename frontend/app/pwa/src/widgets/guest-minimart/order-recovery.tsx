import { useState } from 'react';
import { Button, Card, CheckCircle, Clock, ContentActionCard, Text, XStack, YStack } from '@di/ui';
import { ContentDialog } from '@di/ui/option-dialog.web';
import { PagedText } from '@di/ui/paged-text.web';
import type { GuestItem } from '@repo/entities/guest-minimart';
import type { GuestOrderSubmission, GuestOrderSubmissionState } from '@repo/features/place-guest-order';
import { describeRequestError, formatPrice, useGuestText } from '@/shared/lib';
import { useGuestViewport } from '@/shared/platform';

/** Full original intent remains reachable in pages; retry never rebuilds it from today's catalog. */
export function OrderRecovery({
  state,
  submission,
  catalog,
  onViewServices,
}: {
  state: GuestOrderSubmissionState;
  submission: GuestOrderSubmission;
  catalog: readonly GuestItem[];
  onViewServices(): void;
}) {
  const { t, locale, message } = useGuestText();
  const viewport = useGuestViewport();
  const [detailsOpen, setDetailsOpen] = useState(false);
  const total = state.order?.total ?? state.input?.expectedTotal;
  const settlement = state.order?.settlement ?? state.input?.settlement;
  const detail = state.error ? describeRequestError(state.error) : null;
  const explanation = state.storageUnavailable
    ? t(
        'Không truy cập được trạng thái đơn trên thiết bị. Hãy kiểm tra quyền lưu trữ của trình duyệt hoặc nhờ lễ tân kiểm tra đơn trước khi đặt thêm.',
      )
    : state.order
      ? t('Khách sạn đã nhận đơn {0}. Chỉ còn hoàn tất lưu trạng thái trên thiết bị.', state.order.code)
      : t('Đơn có thể đã đến khách sạn. Thử lại sẽ kiểm tra và tiếp tục đúng đơn này, không tạo thêm đơn trùng.');
  const text = [
    explanation,
    ...(state.order?.items.map((item) => t('{0} × {1}', item.itemName, item.qty)) ??
      state.input?.items.map((item) =>
        t('{0} × {1}', catalog.find((entry) => entry.id === item.itemId)?.name ?? t('Món trong đơn trước'), item.qty),
      ) ??
      []),
    ...(settlement ? [t(settlement === 'CASH' ? 'Thanh toán tiền mặt khi nhận hàng' : 'Ghi vào hóa đơn phòng')] : []),
    total === undefined
      ? null
      : [t(state.order ? 'Tổng cộng' : 'Tổng đã xác nhận'), formatPrice(total, locale)].join(': '),
    state.order?.note ?? state.input?.note,
    detail ? message(detail) : null,
    t('Nếu vẫn chưa xác nhận được, hãy liên hệ lễ tân trước khi đặt thêm.'),
  ]
    .filter((part): part is string => Boolean(part))
    .join('\n\n');
  return (
    <YStack flex={1} minHeight={0} gap={12}>
      <YStack flex={1} minHeight={0} gap={12}>
        <Card padding={12} gap={8} flexShrink={0}>
          <XStack gap={8} alignItems="center">
            {state.order ? (
              <CheckCircle size={22} color="$actionTextThemed" aria-hidden />
            ) : (
              <Clock size={22} color="$actionTextThemed" aria-hidden />
            )}
            <Text
              role="heading"
              aria-level={1}
              aria-live="polite"
              aria-atomic
              fontSize={16}
              lineHeight={20}
              fontWeight="700"
              flex={1}
              minWidth={0}
            >
              {state.order
                ? t('Đơn đã được ghi nhận')
                : state.pending
                  ? t('Đang xác nhận đơn hàng…')
                  : !state.restored && !state.error
                    ? t('Đang kiểm tra đơn trước đó…')
                    : !state.restored
                      ? t('Chưa kiểm tra được đơn trước đó')
                      : t('Tiếp tục đơn hàng đang chờ')}
            </Text>
          </XStack>
          <Text muted color={state.storageUnavailable ? '$mobileDanger' : '$muted'}>
            {state.storageUnavailable
              ? t('Kiểm tra đơn với lễ tân trước khi đặt thêm.')
              : state.order
                ? explanation
                : t('Thử lại sẽ tiếp tục đúng đơn này, không tạo đơn trùng.')}
          </Text>
        </Card>
        <Card padding={12} backgroundColor="$subtle" borderWidth={0} flexShrink={0}>
          <ContentActionCard
            appearance="plain"
            accessibilityLabel={t('Xem chi tiết')}
            onPress={() => setDetailsOpen(true)}
          >
            <YStack flex={1} minWidth={0} gap={4}>
              {state.order && <Text fontWeight="700">{state.order.code}</Text>}
              {total !== undefined && (
                <XStack gap={8} alignItems="center">
                  <Text variant="caption" muted>
                    {t(state.order ? 'Tổng cộng' : 'Tổng đã xác nhận')}
                  </Text>
                  <Text
                    flex={1}
                    minWidth={0}
                    textAlign="right"
                    fontSize={22}
                    lineHeight={28}
                    fontWeight="700"
                    color="$actionTextThemed"
                    style={{ overflowWrap: 'anywhere' }}
                  >
                    {formatPrice(total, locale)}
                  </Text>
                </XStack>
              )}
              {settlement && (
                <Text numberOfLines={1}>
                  {t(settlement === 'CASH' ? 'Thanh toán tiền mặt khi nhận hàng' : 'Ghi vào hóa đơn phòng')}
                </Text>
              )}
              <Text fontWeight="600" color="$actionTextThemed">
                {t('Xem chi tiết')}
              </Text>
            </YStack>
          </ContentActionCard>
        </Card>
      </YStack>
      <YStack gap={8} flexShrink={0}>
        {(state.restored || Boolean(state.error)) && (
          <Button
            disabled={state.pending}
            onPress={() => {
              const operation = state.restored ? submission.retry() : submission.restore();
              void operation.catch(() => undefined);
            }}
          >
            {state.pending
              ? t('Đang xác nhận…')
              : state.order
                ? t('Hoàn tất')
                : t(state.restored ? 'Thử lại đơn đang chờ' : 'Thử lại')}
          </Button>
        )}
        <Button intent="outline" onPress={onViewServices}>
          {t('Xem yêu cầu dịch vụ')}
        </Button>
      </YStack>
      {detailsOpen && (
        <ContentDialog
          title={t('Xem chi tiết')}
          closeLabel={t('Đóng')}
          closePlacement="header"
          onClose={() => setDetailsOpen(false)}
        >
          <YStack height={Math.max(120, Math.min(360, (viewport.height || 568) - 180))}>
            <PagedText text={text} previousLabel={t('Trang trước')} nextLabel={t('Trang sau')} />
          </YStack>
        </ContentDialog>
      )}
    </YStack>
  );
}
