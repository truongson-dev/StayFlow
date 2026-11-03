import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { HttpClient } from '@repo/shared/api';
import type { AdminTemplate, AdminPermission } from '@repo/entities/admin-access';
import {
  adminTemplateFieldErrors,
  adminTemplateFieldOrder,
  manageAdminAccessMutationOptions,
} from '@repo/features/manage-admin-access';
import { translateFieldErrors } from '@repo/shared/lib';
import { ToastNotice, Button, Text, FieldGroup, Form, FormField, Checkbox, XStack, useForm } from '@di/ui';
import { DesktopOverlayClose, useDraftChanges, DesktopOverlay } from '@di/ui/desktop.web';
import { requestError } from '@/shared/lib';
import { useConsoleText } from '@/shared/i18n';
import { PermissionPicker } from './permission-picker';
export function TemplateEditor({
  client,
  sessionScope,
  getScope,
  template,
  catalog,
  onClose,
}: {
  client: HttpClient;
  sessionScope: string;
  getScope: () => string | null;
  template: AdminTemplate | null;
  catalog: AdminPermission[];
  onClose: () => void;
}) {
  const { t, message } = useConsoleText();
  const [input, setInput] = useState({
    code: template?.code ?? '',
    name: template?.name ?? '',
    description: template?.description ?? '',
    active: template?.active ?? true,
    permissionCodes: template?.permissionCodes ?? [],
    expectedRevision: template?.revision ?? null,
  });
  const queryClient = useQueryClient(),
    mutation = useMutation(
      manageAdminAccessMutationOptions({
        client,
        sessionScope,
        getScope,
        queryClient,
      }),
    );
  const dirty = useDraftChanges(input);
  const form = useForm({
    errors: translateFieldErrors(adminTemplateFieldErrors(input), message),
    order: adminTemplateFieldOrder,
    busy: mutation.isPending,
  });
  return (
    <Form form={form} onSubmit={() => mutation.mutate({ kind: 'template', input }, { onSuccess: onClose })}>
      <DesktopOverlay
        isDirty={dirty}
        closeDisabled={mutation.isPending}
        title={template ? t('Chỉnh sửa mẫu') : t('Tạo mẫu phân quyền')}
        showClose
        onClose={() => {
          if (!mutation.isPending) onClose();
        }}
        footer={
          <>
            <DesktopOverlayClose intent="outline" disabled={mutation.isPending} onPress={onClose}>
              {t('Hủy')}
            </DesktopOverlayClose>
            <Form.Submit component={Button} busyLabel={t('Đang xử lý…')}>
              {t('Lưu mẫu')}
            </Form.Submit>
          </>
        }
      >
        {template ? (
          <Text muted>{t('Mã: {0}', template.code)}</Text>
        ) : (
          <FormField
            appearance="comfortable"
            disabled={mutation.isPending}
            label={t('Mã mẫu')}
            name="code"
            hint={t('Chữ in hoa, số và dấu gạch dưới; 2–64 ký tự.')}
            initialValue={input.code}
            onChange={(code) => setInput({ ...input, code })}
            required
          />
        )}
        <FormField
          appearance="comfortable"
          disabled={mutation.isPending}
          label={t('Tên mẫu')}
          name="name"
          initialValue={input.name}
          onChange={(name) => setInput({ ...input, name })}
          required
        />
        <FormField
          appearance="comfortable"
          disabled={mutation.isPending}
          label={t('Mô tả')}
          name="description"
          initialValue={input.description}
          onChange={(description) => setInput({ ...input, description })}
        />
        <XStack gap={12} alignItems="center">
          <Checkbox
            disabled={mutation.isPending}
            aria-label={t('Cho phép áp dụng mẫu')}
            checked={input.active}
            onCheckedChange={(active) => setInput({ ...input, active: active === true })}
          />
          <Text>{t('Cho phép áp dụng mẫu')}</Text>
        </XStack>
        <Text muted>{t('Thay đổi này chỉ cập nhật mẫu, không ảnh hưởng tài khoản đã áp dụng trước đó.')}</Text>
        <FieldGroup name="permissionCodes" label={t('Quyền trong mẫu')}>
          <PermissionPicker
            catalog={catalog}
            value={input.permissionCodes}
            onChange={(permissionCodes) => setInput({ ...input, permissionCodes })}
            disabled={mutation.isPending}
          />
        </FieldGroup>
        {mutation.isError && (
          <ToastNotice tone="error" eventKey={mutation.error}>
            {message(requestError(mutation.error))}
          </ToastNotice>
        )}
      </DesktopOverlay>
    </Form>
  );
}
