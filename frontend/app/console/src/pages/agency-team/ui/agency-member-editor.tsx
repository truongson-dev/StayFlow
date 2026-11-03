import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Field, Form, Input, PasswordInput, Text, ToastNotice, YStack, useForm } from '@di/ui';
import { DesktopOverlay, DesktopOverlayClose, SelectField, useDraftChanges } from '@di/ui/desktop.web';
import { agencyMemberRoleLabels, type AgencyMember, type AgencyMemberRole } from '@repo/entities/agency';
import {
  agencyMemberFieldErrors,
  agencyMemberFieldOrder,
  agencyServerField,
  createAgencyMemberMutationOptions,
  createAgencyMemberSchema,
  agencyMemberEditSchema,
  manageAgencyMemberAccountMutationOptions,
  type CreateAgencyMemberInput,
} from '@repo/features/manage-agency';
import type { HttpClient } from '@repo/shared/api';
import { useConsoleText } from '@/shared/i18n';
import { translateFieldErrors } from '@repo/shared/lib';
import { requestError, serverFieldError } from '@/shared/lib';
import { useExistingLoginNotice } from '@/shared/ui';

export function AgencyMemberEditor({
  client,
  sessionScope,
  getScope,
  onClose,
  member,
}: {
  client: HttpClient;
  sessionScope: string;
  getScope: () => string | null;
  onClose: () => void;
  member?: AgencyMember;
}) {
  const { t, message } = useConsoleText();
  const noticeExistingLogin = useExistingLoginNotice();
  const [draft, setDraft] = useState<CreateAgencyMemberInput>({
    name: member?.name ?? '',
    email: member?.email ?? '',
    password: '',
    phone: member?.phone ?? '',
    role: 'CUSTOMER_CARE',
  });
  const action = useMutation(
    createAgencyMemberMutationOptions({ client, sessionScope, getScope, queryClient: useQueryClient() }),
  );
  const edit = useMutation(
    manageAgencyMemberAccountMutationOptions({ client, sessionScope, getScope, queryClient: useQueryClient() }),
  );
  const pending = action.isPending || edit.isPending;
  const failure = action.error ?? edit.error;
  const parsed = member
    ? agencyMemberEditSchema(member.email).safeParse({ ...draft, id: member.id, expectedUpdatedAt: member.updatedAt })
    : createAgencyMemberSchema.safeParse(draft);
  const dirty = useDraftChanges(draft);
  const update = (key: keyof CreateAgencyMemberInput, value: string) =>
    setDraft((current) => ({ ...current, [key]: value }));
  const serverField = agencyServerField(failure);
  const form = useForm({
    errors: translateFieldErrors(agencyMemberFieldErrors(draft, !member, member?.email), message),
    order: agencyMemberFieldOrder,
    values: draft,
    server: serverFieldError(failure, serverField, message),
    busy: pending,
  });
  const submit = () => {
    if (!parsed.success) return;
    if (member) {
      edit.mutate(
        {
          kind: 'update',
          input: {
            ...agencyMemberEditSchema(member.email).parse({
              ...draft,
              id: member.id,
              expectedUpdatedAt: member.updatedAt,
            }),
            originalEmail: member.email,
          },
        },
        { onSuccess: onClose },
      );
    } else
      action.mutate(createAgencyMemberSchema.parse(draft), {
        onSuccess: (created) => {
          noticeExistingLogin(created);
          onClose();
        },
      });
  };
  return (
    <Form form={form} onSubmit={submit}>
      <DesktopOverlay
        mode="dialog"
        title={t(member ? 'Sửa tài khoản thành viên' : 'Tạo tài khoản thành viên')}
        isDirty={dirty}
        closeDisabled={pending}
        onClose={onClose}
        footer={
          <>
            <DesktopOverlayClose intent="outline" disabled={pending} onPress={onClose}>
              {t('Hủy')}
            </DesktopOverlayClose>
            <Form.Submit>{t(pending ? 'Đang lưu…' : member ? 'Lưu thay đổi' : 'Tạo tài khoản')}</Form.Submit>
          </>
        }
      >
        <YStack gap={16} minWidth={0}>
          <Text muted>
            {t(
              member
                ? 'Đổi email đăng nhập sẽ kết thúc các phiên đăng nhập hiện tại của thành viên.'
                : 'Tài khoản được tạo trực tiếp trong Agency của bạn. Không thêm tài khoản đã tồn tại.',
            )}
          </Text>
          <Field label={t('Họ và tên')} name="name" required>
            {({ id, describedBy, invalid }) => (
              <Input
                id={id}
                aria-describedby={describedBy}
                aria-invalid={invalid}
                aria-label={t('Họ và tên')}
                value={draft.name}
                onChangeText={(v) => update('name', v)}
                disabled={pending}
              />
            )}
          </Field>
          <Field label={t('Email đăng nhập')} name="email" required>
            {({ id, describedBy, invalid }) => (
              <Input
                id={id}
                aria-describedby={describedBy}
                aria-invalid={invalid}
                aria-label={t('Email đăng nhập')}
                inputMode="email"
                autoCapitalize="none"
                value={draft.email}
                onChangeText={(v) => update('email', v)}
                disabled={pending}
              />
            )}
          </Field>
          {!member && (
            <Field
              label={t('Mật khẩu ban đầu')}
              name="password"
              required
              hint={t('Từ 6 đến 128 ký tự, gồm chữ và số.')}
            >
              {({ id, describedBy, invalid }) => (
                <PasswordInput
                  id={id}
                  aria-describedby={describedBy}
                  aria-invalid={invalid}
                  aria-label={t('Mật khẩu ban đầu')}
                  showPasswordLabel={t('Hiện mật khẩu')}
                  hidePasswordLabel={t('Ẩn mật khẩu')}
                  autoComplete="new-password"
                  value={draft.password}
                  onChangeText={(v) => update('password', v)}
                  disabled={pending}
                />
              )}
            </Field>
          )}
          <Field label={t('Số điện thoại')} name="phone">
            {({ id, describedBy, invalid }) => (
              <Input
                id={id}
                aria-describedby={describedBy}
                aria-invalid={invalid}
                aria-label={t('Số điện thoại')}
                inputMode="tel"
                value={draft.phone ?? ''}
                onChangeText={(v) => update('phone', v)}
                disabled={pending}
              />
            )}
          </Field>
          {!member && (
            <>
              <Field label={t('Vai trò ban đầu')}>
                <SelectField
                  accessibilityLabel={t('Vai trò ban đầu')}
                  value={draft.role}
                  onValueChange={(v) => update('role', v)}
                  disabled={pending}
                  options={(['ADMINISTRATOR', 'CONSULTANT', 'CUSTOMER_CARE'] as AgencyMemberRole[]).map((role) => ({
                    value: role,
                    label: t(agencyMemberRoleLabels[role]),
                  }))}
                />
              </Field>
              <Text muted fontSize={12}>
                {t('Vai trò cung cấp quyền ban đầu. Bạn có thể chỉnh quyền riêng sau khi tạo tài khoản.')}
              </Text>
            </>
          )}
          {failure && !serverField && (
            <ToastNotice tone="error" eventKey={failure}>
              {message(requestError(failure))}
            </ToastNotice>
          )}
        </YStack>
      </DesktopOverlay>
    </Form>
  );
}
