import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button, FieldGroup, Form, LoadFailedState, Text, ToastNotice, XStack, YStack, useForm } from '@di/ui';
import { ContentDialog, ContentDialogActions } from '@di/ui/option-dialog.web';
import { checkinGroupQueryOptions, usableIdentities } from '@repo/entities/guest';
import { checkinHandoffFieldErrors, checkinHandoffFieldOrder } from '@repo/features/check-in-stay';
import type { HttpClient } from '@repo/shared/api';
import { translateFieldErrors } from '@repo/shared/lib';
import { translateMessage, translateUi, useUiLanguage } from '@/shared/lib';

export function CheckinHandoffDialog({
  dependencies: d,
  code,
  onShown,
  onClose,
  onAccept,
}: {
  dependencies: { client: HttpClient; sessionScope: string; accommodationId: string };
  code: string;
  /** The dialog is on screen: the desk is being handed a code to open. */
  onShown?: () => void;
  onClose: () => void;
  onAccept: () => void;
}) {
  useUiLanguage();
  useEffect(() => {
    onShown?.();
  }, [onShown]);
  const group = useQuery(checkinGroupQueryOptions(d.client, d.sessionScope, d.accommodationId, code));
  const available = group.data ? usableIdentities(group.data) : [];
  const form = useForm({
    errors: translateFieldErrors(checkinHandoffFieldErrors(available.length), translateMessage),
    order: checkinHandoffFieldOrder,
  });
  return (
    <ContentDialog
      title={translateUi('Nhận phòng từ mã QR')}
      closeLabel={translateUi('Đóng')}
      closePlacement="header"
      onClose={onClose}
    >
      <Form form={form} onSubmit={onAccept}>
        <YStack gap="$md">
          <Text variant="subtitle" fontWeight="700">
            {code}
          </Text>
          {group.isPending && <Text role="status">{translateUi('Đang tải…')}</Text>}
          {group.isError && (
            <ToastNotice
              eventKey={group.error}
              action={{ label: translateUi('Thử lại'), onPress: () => void group.refetch() }}
            >
              {translateUi('Không tải được bản khai báo.')}
            </ToastNotice>
          )}
          {group.isError && !group.data && (
            <LoadFailedState
              message={translateUi('Chưa tải được bản khai báo.')}
              onRetry={() => void group.refetch()}
            />
          )}
          {group.data && (
            <FieldGroup name="people" label={translateUi('Khách đã khai báo')}>
              <YStack gap="$sm">
                <Text fontWeight="600">
                  {group.data.group.preferredRoomTypeName || group.data.group.roomPreference
                    ? translateUi(
                        'Hạng phòng khách mong muốn: {0}',
                        group.data.group.preferredRoomTypeName ?? group.data.group.roomPreference,
                      )
                    : translateUi('Khách nhờ lễ tân tư vấn hạng phòng')}
                </Text>
                <Text muted>{translateUi('Chọn đặt phòng và phòng để tiếp tục nhận khách đã khai báo.')}</Text>
                {group.data.group.people.map((person) => (
                  <XStack key={person.id} gap="$sm" justifyContent="space-between" flexWrap="wrap">
                    <Text flex={1} minWidth={0} style={{ overflowWrap: 'anywhere' }}>
                      {person.person?.fullName || translateUi('Thông tin đã được xóa')}
                    </Text>
                    {(person.reservationId || person.bookingId) && <Text muted>{translateUi('Đã nhận phòng')}</Text>}
                  </XStack>
                ))}
                {available.length === 0 && <Text muted>{translateUi('Nhóm không còn người nào để nhận phòng.')}</Text>}
              </YStack>
            </FieldGroup>
          )}
          <ContentDialogActions>
            <Form.Submit disabled={!group.data}>{translateUi('OK · Chọn đặt phòng')}</Form.Submit>
          </ContentDialogActions>
          <ContentDialogActions>
            <Button intent="ghost" onPress={onClose}>
              {translateUi('Để sau')}
            </Button>
          </ContentDialogActions>
        </YStack>
      </Form>
    </ContentDialog>
  );
}
