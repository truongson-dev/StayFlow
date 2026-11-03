import { useState } from 'react';
import type { Agency } from '@repo/entities/agency';
import { ToastNotice, Button, Field, Form, FormField, PasswordInput, Text, useForm } from '@di/ui';
import { DesktopOverlayClose, useDraftChanges, DesktopOverlay } from '@di/ui/desktop.web';
import { agencyFieldErrors, agencyFieldOrder, agencyServerField } from '@repo/features/manage-agency';
import { translateFieldErrors } from '@repo/shared/lib';
import { useConsoleText } from '@/shared/i18n';
import { requestError, serverFieldError } from '@/shared/lib';
export function AgencyEditor({
  agency,
  busy,
  failure,
  onSave,
  onClose,
}: {
  agency: Agency | null;
  busy: boolean;
  /** The last refused save; a failure naming a field shows on it, any other as a toast. */
  failure?: unknown;
  onSave: (input: { name: string; email: string; phone: string; password: string }) => void;
  onClose: () => void;
}) {
  const { t, message } = useConsoleText();
  const [input, setInput] = useState({
    name: agency?.name ?? '',
    email: agency?.email ?? '',
    phone: agency?.phone ?? '',
    password: '',
  });
  const dirty = useDraftChanges(input);
  const serverField = agencyServerField(failure);
  const form = useForm({
    errors: translateFieldErrors(agencyFieldErrors(input, !agency), message),
    order: agencyFieldOrder,
    values: input,
    server: serverFieldError(failure, serverField, message),
    busy,
  });
  return (
    <Form form={form} onSubmit={() => onSave(input)}>
      <DesktopOverlay
        isDirty={dirty}
        closeDisabled={busy}
        showClose
        title={agency ? t('Cập nhật đối tác') : t('Tạo đối tác')}
        onClose={onClose}
        footer={
          <>
            <DesktopOverlayClose intent="outline" disabled={busy} onPress={onClose}>
              {t('Hủy')}
            </DesktopOverlayClose>
            <Form.Submit component={Button}>
              {busy ? t('Đang lưu…') : agency ? t('Lưu thay đổi') : t('Tạo đối tác')}
            </Form.Submit>
          </>
        }
      >
        <Text muted fontSize={14} lineHeight={22}>
          {agency
            ? t('Thông tin liên hệ của Agency. Thay đổi email tại đây không đổi email đăng nhập của thành viên.')
            : t('Tạo Agency và tài khoản quản trị đầu tiên. Sau đó có thể mời thêm thành viên.')}
        </Text>
        <FormField
          appearance="comfortable"
          label={t('Tên đối tác')}
          name="name"
          initialValue={input.name}
          onChange={(name) => setInput({ ...input, name })}
          required
        />
        <FormField
          appearance="comfortable"
          label={t('Email')}
          name="email"
          type="email"
          initialValue={input.email}
          onChange={(email) => setInput({ ...input, email })}
          required
        />
        <FormField
          appearance="comfortable"
          label={t('Số điện thoại')}
          name="phone"
          initialValue={input.phone}
          onChange={(phone) => setInput({ ...input, phone })}
        />
        {!agency && (
          <Field label={t('Mật khẩu ban đầu')} name="password" required hint={t('6–128 ký tự, có chữ và số')}>
            {({ id, describedBy, invalid }) => (
              <PasswordInput
                id={id}
                appearance="desktop"
                aria-describedby={describedBy}
                aria-invalid={invalid}
                value={input.password}
                onChangeText={(password) => setInput({ ...input, password })}
                disabled={busy}
                autoComplete="new-password"
                showPasswordLabel={t('Hiện mật khẩu')}
                hidePasswordLabel={t('Ẩn mật khẩu')}
              />
            )}
          </Field>
        )}
        {!!failure && !serverField && (
          <ToastNotice tone="error" eventKey={failure}>
            {message(requestError(failure))}
          </ToastNotice>
        )}
      </DesktopOverlay>
    </Form>
  );
}
