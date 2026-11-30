import { SelectField } from '@di/ui/desktop.web';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { HttpClient } from '@repo/shared/api';
import {
  adminHistoryQueryOptions,
  adminPermissionLabel,
  adminTemplateLabel,
  type AdminAccountAccess,
  type AdminPermission,
  type AdminTemplate,
} from '@repo/entities/admin-access';
import { manageAdminAccessMutationOptions } from '@repo/features/manage-admin-access';
import { LoadFailedState, ToastNotice, Button, Text, XStack, YStack } from '@di/ui';
import { DesktopOverlay, DesktopOverlayClose, ConsoleSurface } from '@di/ui/desktop.web';

import { formatDateTime, requestError } from '@/shared/lib';
import { useConsoleText } from '@/shared/i18n';
import { PermissionPicker } from './permission-picker';

/** Change kinds recorded by Authorization; an unknown kind shows its code. */
const historyActions: Record<string, string> = {
  GRANT: 'Cấp quyền',
  REVOKE: 'Thu hồi quyền',
  REPLACE: 'Thay thế quyền',
  APPLY_TEMPLATE: 'Áp dụng mẫu',
};
export function AccessEditor({
  client,
  sessionScope,
  getScope,
  account,
  name,
  actorName,
  catalog,
  templates,
  canUpdate,
  canHistory,
  onClose,
}: {
  client: HttpClient;
  sessionScope: string;
  getScope: () => string | null;
  account: AdminAccountAccess;
  /** The Agency or Admin name the accounts list shows (the sign-in email when no name is known). */
  name: string;
  /** Names who made a change from the accounts list; an account outside it shows no actor. */
  actorName: (accountId: string) => string | undefined;
  catalog: AdminPermission[];
  templates: AdminTemplate[];
  canUpdate: boolean;
  canHistory: boolean;
  onClose: () => void;
}) {
  const { t, message, intl } = useConsoleText();
  const [codes, setCodes] = useState(account.permissionCodes),
    [revision, setRevision] = useState(account.revision),
    [template, setTemplate] = useState(''),
    [confirm, setConfirm] = useState(false),
    [page, setPage] = useState(0),
    [saved, setSaved] = useState(false);
  const queryClient = useQueryClient();
  const mutation = useMutation(
    manageAdminAccessMutationOptions({
      client,
      sessionScope,
      getScope,
      queryClient,
    }),
  );
  const history = useQuery({
    ...adminHistoryQueryOptions(client, sessionScope, account.accountId, page),
    enabled: canHistory,
  });
  const selectedTemplate = templates.find((item) => item.code === template);
  const editable = canUpdate && account.type !== 'ADMIN' && account.active;
  const stale = account.revision !== revision;
  return (
    <DesktopOverlay
      isDirty={JSON.stringify(codes) !== JSON.stringify(account.permissionCodes)}
      closeDisabled={mutation.isPending}
      title={name}
      showClose
      onClose={() => {
        if (!mutation.isPending) onClose();
      }}
      footer={
        <>
          <DesktopOverlayClose intent="outline" disabled={mutation.isPending} onPress={onClose}>
            {t('Đóng')}
          </DesktopOverlayClose>
          {editable && (
            <Button
              disabled={mutation.isPending || stale}
              onPress={() =>
                mutation.mutate(
                  {
                    kind: 'replace',
                    accountId: account.accountId,
                    expectedRevision: revision,
                    permissionCodes: codes,
                  },
                  {
                    onSuccess: (result) => {
                      if (!('accountId' in result)) return;
                      setCodes(result.permissionCodes);
                      setRevision(result.revision);
                      setSaved(true);
                    },
                  },
                )
              }
            >
              {t('Lưu quyền')}
            </Button>
          )}
        </>
      }
    >
      <Text muted>
        {account.type === 'ADMIN'
          ? t('Quản trị viên có toàn quyền trên nền tảng. Không cần cấp quyền riêng.')
          : t('Quyền có hiệu lực ngay sau khi lưu, kể cả với phiên đang đăng nhập.')}
      </Text>
      {stale && (
        <ToastNotice
          tone="error"
          action={{
            label: t('Tải bản mới'),
            onPress: () => {
              setCodes(account.permissionCodes);
              setRevision(account.revision);
              setSaved(false);
            },
          }}
        >
          {t('Quyền đã được cập nhật ở nơi khác. Tải bản mới trước khi tiếp tục.')}
        </ToastNotice>
      )}
      {editable && templates.some((item) => item.active) && (
        <ConsoleSurface padding={16}>
          <Text fontWeight="600">{t('Áp dụng mẫu')}</Text>
          <Text muted>
            {t('Mẫu thay thế toàn bộ quyền hiện tại. Chỉnh sửa mẫu về sau không làm đổi quyền đã áp dụng.')}
          </Text>
          <XStack gap={12} flexWrap="wrap">
            <YStack flex={1} minWidth={200}>
              <SelectField
                appearance="popover"
                accessibilityLabel={t('Mẫu phân quyền')}
                value={template}
                onValueChange={(v) => {
                  setTemplate(v);
                  setConfirm(false);
                }}
                options={[
                  { value: '', label: t('Chọn mẫu') },
                  ...templates
                    .filter((item) => item.active)
                    .map((item) => ({ value: item.code, label: adminTemplateLabel(item, t) })),
                ]}
              />
            </YStack>
            <Button
              intent="outline"
              disabled={!template || mutation.isPending || stale}
              onPress={() => setConfirm(true)}
            >
              {t('Áp dụng mẫu')}
            </Button>
          </XStack>
          {confirm && (
            <YStack gap={12}>
              <Text>
                {t(
                  'Thay thế toàn bộ quyền bằng mẫu “{0}”?',
                  selectedTemplate ? adminTemplateLabel(selectedTemplate, t) : '',
                )}
              </Text>
              <XStack gap={12}>
                <Button intent="ghost" onPress={() => setConfirm(false)}>
                  {t('Hủy')}
                </Button>
                <Button
                  disabled={mutation.isPending}
                  onPress={() =>
                    mutation.mutate(
                      {
                        kind: 'apply',
                        accountId: account.accountId,
                        expectedRevision: revision,
                        templateCode: template,
                      },
                      {
                        onSuccess: (result) => {
                          if (!('accountId' in result)) return;
                          setCodes(result.permissionCodes);
                          setRevision(result.revision);
                          setConfirm(false);
                          setSaved(true);
                        },
                      },
                    )
                  }
                >
                  {t('Xác nhận áp dụng')}
                </Button>
              </XStack>
            </YStack>
          )}
        </ConsoleSurface>
      )}
      <PermissionPicker
        catalog={catalog}
        value={codes}
        onChange={(v) => {
          setCodes(v);
          setSaved(false);
        }}
        disabled={!editable || mutation.isPending || stale}
      />
      {saved && <ToastNotice tone="success">{t('Đã lưu quyền.')}</ToastNotice>}
      {mutation.isError && (
        <ToastNotice tone="error" eventKey={mutation.error}>
          {message(requestError(mutation.error))}
        </ToastNotice>
      )}
      {canHistory && (
        <YStack gap={16}>
          <Text fontWeight="600">{t('Lịch sử thay đổi')}</Text>
          {history.isPending && <Text>{t('Đang tải lịch sử…')}</Text>}
          {history.isError && (
            <>
              <ToastNotice
                eventKey={history.error}
                action={{ label: t('Tải lại lịch sử'), onPress: () => void history.refetch() }}
              >
                {t('Tải lại lịch sử')}
              </ToastNotice>
              {!history.data && (
                <LoadFailedState
                  message={t('Chưa tải được lịch sử thay đổi.')}
                  onRetry={() => void history.refetch()}
                />
              )}
            </>
          )}
          {history.data?.items.length === 0 && <Text muted>{t('Chưa có thay đổi quyền.')}</Text>}
          {history.data?.items.map((h) => (
            <ConsoleSurface key={h.id} padding={16}>
              <Text fontSize={14}>
                {t(historyActions[h.action] ?? h.action)} · {formatDateTime(h.occurredAt, intl)}
              </Text>
              <Text muted fontSize={12}>
                {actorName(h.actorAccountId)
                  ? t('Bởi {0} · Phiên bản {1}', actorName(h.actorAccountId), h.revision)
                  : t('Phiên bản {0}', h.revision)}
              </Text>
              <Text fontSize={13}>
                {t('Thêm:')}{' '}
                {h.after
                  .filter((c) => !h.before.includes(c))
                  .map((c) => adminPermissionLabel(c, t, catalog.find((p) => p.code === c)?.name))
                  .join(', ') || '—'}
              </Text>
              <Text fontSize={13}>
                {t('Bỏ:')}{' '}
                {h.before
                  .filter((c) => !h.after.includes(c))
                  .map((c) => adminPermissionLabel(c, t, catalog.find((p) => p.code === c)?.name))
                  .join(', ') || '—'}
              </Text>
            </ConsoleSurface>
          ))}
          <XStack gap={12} justifyContent="flex-end">
            <Button intent="outline" disabled={!page || history.isFetching} onPress={() => setPage(page - 1)}>
              {t('Trang trước')}
            </Button>
            <Button
              intent="outline"
              disabled={!history.data?.hasNext || history.isFetching}
              onPress={() => setPage(page + 1)}
            >
              {t('Trang sau')}
            </Button>
          </XStack>
        </YStack>
      )}
    </DesktopOverlay>
  );
}
