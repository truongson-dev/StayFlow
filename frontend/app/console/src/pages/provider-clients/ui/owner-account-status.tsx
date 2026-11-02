import { useRef, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Button, Text, ToastNotice, YStack } from '@di/ui';
import { ownerAccountStatusQueryOptions } from '@repo/entities/agency';
import { changeOwnerAccountStatusMutationOptions } from '@repo/features/manage-owner-account';
import type { HttpClient } from '@repo/shared/api';
import { useConsoleText } from '@/shared/i18n';
import { requestError } from '@/shared/lib';

export function OwnerAccountStatus({
  client,
  sessionScope,
  getScope,
  ownerId,
}: {
  client: HttpClient;
  sessionScope: string;
  getScope: () => string | null;
  ownerId: string;
}) {
  const { t, message } = useConsoleText();
  const status = useQuery(ownerAccountStatusQueryOptions(client, sessionScope, ownerId));
  const change = useMutation(changeOwnerAccountStatusMutationOptions({ client, sessionScope, getScope }));
  const [confirm, setConfirm] = useState<boolean | null>(null);
  const pending = useRef(false);
  async function submit() {
    if (confirm === null || pending.current) return;
    pending.current = true;
    try {
      await change.mutateAsync({ ownerId, active: confirm });
      await status.refetch();
      setConfirm(null);
    } catch {
      /* Mutation state renders the failure and permits an explicit retry. */
    } finally {
      pending.current = false;
    }
  }
  return (
    <YStack gap={12} marginTop={24}>
      <Text fontWeight="700">{t('Tài khoản chủ khách sạn')}</Text>
      {status.isPending && <Text muted>{t('Đang xử lý…')}</Text>}
      {status.isError && (
        <ToastNotice
          tone="error"
          eventKey={status.error}
          action={{ label: t('Thử lại'), onPress: () => void status.refetch() }}
        >
          {message(requestError(status.error))}
        </ToastNotice>
      )}
      {status.data && (
        <>
          <Text>{t(status.data.active ? 'Tài khoản đang hoạt động' : 'Tài khoản đã bị khóa')}</Text>
          <Text muted>
            {t(
              'Khóa tài khoản sẽ đăng xuất chủ khách sạn khỏi tất cả thiết bị. Khách sạn và nhân viên vẫn hoạt động bình thường.',
            )}
          </Text>
          {confirm === null ? (
            <Button
              intent="outline"
              onPress={() => {
                change.reset();
                setConfirm(!status.data.active);
              }}
            >
              {t(status.data.active ? 'Khóa tài khoản chủ' : 'Mở khóa tài khoản chủ')}
            </Button>
          ) : (
            <YStack gap={12}>
              <Text>
                {t(confirm ? 'Xác nhận mở khóa tài khoản chủ khách sạn?' : 'Xác nhận khóa tài khoản chủ khách sạn?')}
              </Text>
              <Button disabled={change.isPending} onPress={() => void submit()}>
                {t(change.isPending ? 'Đang xử lý…' : 'Xác nhận')}
              </Button>
              <Button intent="ghost" disabled={change.isPending} onPress={() => setConfirm(null)}>
                {t('Hủy')}
              </Button>
            </YStack>
          )}
        </>
      )}
      {change.isError && (
        <ToastNotice tone="error" eventKey={change.error}>
          {message(requestError(change.error))}
        </ToastNotice>
      )}
    </YStack>
  );
}
