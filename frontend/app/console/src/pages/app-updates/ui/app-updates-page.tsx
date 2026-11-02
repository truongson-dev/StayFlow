import { useState, useRef, type ComponentRef } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import type { HttpClient } from '@repo/shared/api';
import type { ClientPlatform } from '@repo/shared/config';
import { appUpdatePoliciesQuery, type AppUpdatePolicy } from '@repo/entities/app-update';
import {
  appUpdateFieldErrors,
  appUpdateFieldOrder,
  saveAppUpdatePolicyMutation,
} from '@repo/features/manage-app-updates';
import { translateFieldErrors } from '@repo/shared/lib';
import {
  Button,
  Text,
  XStack,
  YStack,
  Input,
  Label,
  Checkbox,
  LoadFailedState,
  FieldGroup,
  Form,
  useForm,
} from '@di/ui';
import { ContentDialog } from '@di/ui/option-dialog.web';
import { useConsoleText } from '@/shared/i18n';

const platforms: ClientPlatform[] = ['ANDROID', 'IOS', 'EXTENSION', 'CONSOLE'];
export function AppUpdatesPage({ client, scope }: { client: HttpClient; scope: string }) {
  const { t } = useConsoleText();
  const query = useQuery(appUpdatePoliciesQuery(client, scope));
  const [editing, setEditing] = useState<{ platform: ClientPlatform; initial?: AppUpdatePolicy } | null>(null);
  if (query.isPending) return <Text>{t('Đang tải…')}</Text>;
  if (query.isError)
    return <LoadFailedState message={t('Chưa tải được chính sách cập nhật.')} onRetry={() => void query.refetch()} />;
  return (
    <YStack gap={16} maxWidth={1000}>
      <Text muted>
        {t('Chỉ công bố sau khi phiên bản đã có trên cửa hàng. Thu hồi thông báo không gỡ bản đã cài.')}
      </Text>
      {platforms.map((platform) => {
        const policy = query.data.find((item) => item.platform === platform);
        return (
          <XStack
            key={platform}
            alignItems="center"
            gap={16}
            paddingVertical={16}
            borderBottomWidth={1}
            borderColor="$borderColor"
            flexWrap="wrap"
          >
            <YStack flex={1} minWidth={160} gap={4}>
              <Text fontWeight="600">{platform}</Text>
              <Text muted>{policy ? `${policy.version} · ${policy.build}` : t('Chưa cấu hình')}</Text>
            </YStack>
            <Text>{t(policy?.published ? 'Đã công bố' : 'Chưa công bố')}</Text>
            <Button intent="ghost" onPress={() => setEditing({ platform, initial: policy })}>
              {t('Chỉnh sửa')}
            </Button>
          </XStack>
        );
      })}
      <Text muted>
        {t(
          'Android và Extension chỉ hiện cập nhật khi Store xác nhận khả dụng. Console theo bản đang triển khai. iOS dùng chính sách đã công bố.',
        )}
      </Text>
      {editing && (
        <PolicyEditor
          key={editing.platform}
          {...editing}
          client={client}
          scope={scope}
          onClose={() => setEditing(null)}
        />
      )}
    </YStack>
  );
}
function PolicyEditor({
  platform,
  initial,
  client,
  scope,
  onClose,
}: {
  platform: ClientPlatform;
  initial?: AppUpdatePolicy;
  client: HttpClient;
  scope: string;
  onClose: () => void;
}) {
  const { t, message } = useConsoleText();
  const [version, setVersion] = useState(initial?.version ?? '');
  const [build, setBuild] = useState(initial?.build ?? '');
  const [notes, setNotes] = useState(initial?.notes ?? '');
  const [published, setPublished] = useState(initial?.published ?? false);
  const mutation = useMutation(saveAppUpdatePolicyMutation(client, useQueryClient(), scope));
  const versionInput = useRef<ComponentRef<typeof Input>>(null);
  const buildInput = useRef<ComponentRef<typeof Input>>(null);
  const form = useForm({
    errors: translateFieldErrors(appUpdateFieldErrors({ version, build }), message),
    order: appUpdateFieldOrder,
    busy: mutation.isPending,
  });
  const save = () =>
    mutation.mutate(
      { platform, version, build, notes, published, expectedRevision: initial?.revision ?? 0 },
      { onSuccess: onClose },
    );
  return (
    <Form form={form} onSubmit={save}>
      <ContentDialog
        title={`${t('Thông báo cập nhật')} · ${platform}`}
        closeLabel={t('Đóng')}
        onClose={onClose}
        closeDisabled={mutation.isPending}
        footer={
          <XStack gap={12} justifyContent="flex-end">
            <Button intent="ghost" disabled={mutation.isPending} onPress={onClose}>
              {t('Hủy')}
            </Button>
            <Form.Submit component={Button}>{t('Lưu')}</Form.Submit>
          </XStack>
        }
      >
        <YStack gap={12}>
          <Label htmlFor="update-version">{t('Phiên bản')}</Label>
          <FieldGroup control={versionInput} name="version" label={t('Phiên bản')}>
            <Input
              ref={versionInput}
              id="update-version"
              value={version}
              onChangeText={setVersion}
              maxLength={30}
              placeholder="0.1.11"
              aria-invalid={!!form.error('version')}
            />
          </FieldGroup>
          <Label htmlFor="update-build">{t('Mã bản dựng')}</Label>
          <FieldGroup control={buildInput} name="build" label={t('Mã bản dựng')}>
            <Input
              ref={buildInput}
              id="update-build"
              value={build}
              onChangeText={setBuild}
              maxLength={100}
              aria-invalid={!!form.error('build')}
            />
          </FieldGroup>
          <Label htmlFor="update-notes">{t('Nội dung thay đổi')}</Label>
          <Input id="update-notes" value={notes} onChangeText={setNotes} maxLength={500} multiline />
          <XStack alignItems="center" gap={8}>
            <Checkbox
              id="update-published"
              checked={published}
              onCheckedChange={(checked) => setPublished(checked === true)}
            />
            <Label htmlFor="update-published" flex={1} cursor="pointer">
              {t('Đã kiểm tra khả dụng trên cửa hàng — công bố thông báo')}
            </Label>
          </XStack>
          {mutation.isError && (
            <Text role="alert" color="$danger">
              {t('Không lưu được. Chính sách có thể đã thay đổi; đóng và tải lại trước khi sửa.')}
            </Text>
          )}
        </YStack>
      </ContentDialog>
    </Form>
  );
}
