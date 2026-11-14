import { ContentDialogActions } from '@di/ui/option-dialog.web';
import { describeError, translateMessage, translateUi, useUiLanguage } from '@/shared/lib';
import { useId, useState, useRef, type ComponentRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ToastNotice, Button, FieldGroup, Form, Input, Label, Text, XStack, YStack, useForm } from '@di/ui';
import { staffProfileQueryOptions, type Staff } from '@repo/entities/staff';
import {
  staffProfileFieldErrors,
  staffProfileFieldOrder,
  staffProfileServerField,
  type UpdateStaffProfileInput,
} from '@repo/features/update-staff-profile';
import { translateFieldErrors } from '@repo/shared/lib';
import type { HttpClient } from '@repo/shared/api';
import { useNavigationState, type NavigationReporter } from '@/shared/lib';
import { OperationError, QueryFeedback } from '@/widgets/operation-feedback';

interface Props {
  dependencies: { client: HttpClient; sessionScope: string; accommodationId: string };
  staffId: string;
  actorId: string;
  onSave: (input: UpdateStaffProfileInput) => Promise<Staff>;
  onCancel: () => void;
  onNavigationState?: NavigationReporter;
}

export function StaffProfilePage({ dependencies: d, staffId, actorId, onSave, onCancel, onNavigationState }: Props) {
  useUiLanguage();
  const formId = useId();
  const profile = useQuery(staffProfileQueryOptions(d.client, d.sessionScope, d.accommodationId, staffId));
  const [draft, setDraft] = useState<UpdateStaffProfileInput | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [saved, setSaved] = useState(false);
  const value =
    draft ??
    (profile.data
      ? {
          staffId,
          originalEmail: profile.data.email,
          name: profile.data.name,
          email: profile.data.email,
          phone: profile.data.phone,
        }
      : null);
  const dirty = Boolean(
    draft &&
    profile.data &&
    (draft.name !== profile.data.name ||
      draft.email !== profile.data.email ||
      (draft.phone ?? '') !== (profile.data.phone ?? '')),
  );
  useNavigationState(dirty, busy, onNavigationState);
  const serverField = staffProfileServerField(error);
  const nameInput = useRef<ComponentRef<typeof Input>>(null);
  const emailInput = useRef<ComponentRef<typeof Input>>(null);
  const phoneInput = useRef<ComponentRef<typeof Input>>(null);
  const form = useForm({
    errors: value ? translateFieldErrors(staffProfileFieldErrors(value), translateMessage) : {},
    order: staffProfileFieldOrder,
    values: value ?? undefined,
    server: error && serverField ? { field: serverField, message: translateMessage(describeError(error)) } : null,
    busy,
    dirty,
  });
  const selfEmailChanged =
    staffId === actorId && value?.email.trim().toLowerCase() !== profile.data?.email.toLowerCase();
  function change(key: 'name' | 'email' | 'phone', text: string) {
    if (busy || !value) return;
    setDraft({ ...value, [key]: text });
    setError(null);
    setSaved(false);
  }
  async function save() {
    if (busy || !value || !dirty) return;
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      await onSave(value);
      setDraft(null);
      setSaved(true);
      form.reset();
    } catch (cause) {
      setError(cause);
    } finally {
      setBusy(false);
    }
  }
  return (
    <YStack gap="$md">
      <QueryFeedback
        pending={profile.isPending}
        error={profile.error}
        failed={translateUi('Chưa tải được hồ sơ nhân viên.')}
        loaded={!!profile.data}
        onRetry={() => void profile.refetch()}
      />
      {profile.isSuccess && !profile.data && <Text role="status">{translateUi('Không tìm thấy nhân viên.')}</Text>}
      {value && (
        <>
          <Text muted>{translateUi('Cập nhật thông tin liên hệ của {0}.', profile.data?.name ?? '')}</Text>
          <Form form={form} onSubmit={() => void save()}>
            <form
              id={formId}
              onSubmit={(event) => {
                event.preventDefault();
                form.submit(() => void save());
              }}
            >
              <YStack gap="$md">
                <FieldGroup control={nameInput} name="name" label={translateUi('Họ và tên')} gap="$xs">
                  <YStack gap="$xs">
                    <Label htmlFor="staff-profile-name">{translateUi('Họ và tên')}</Label>
                    <Input
                      ref={nameInput}
                      id="staff-profile-name"
                      value={value.name}
                      maxLength={200}
                      disabled={busy}
                      onChangeText={(text) => change('name', text)}
                    />
                  </YStack>
                </FieldGroup>
                <FieldGroup control={emailInput} name="email" label={translateUi('Email')} gap="$xs">
                  <YStack gap="$xs">
                    <Label htmlFor="staff-profile-email">{translateUi('Email')}</Label>
                    <Input
                      ref={emailInput}
                      id="staff-profile-email"
                      type="email"
                      value={value.email}
                      maxLength={254}
                      autoCapitalize="none"
                      disabled={busy}
                      onChangeText={(text) => change('email', text)}
                    />
                  </YStack>
                </FieldGroup>
                <FieldGroup
                  control={phoneInput}
                  name="phone"
                  label={translateUi('Số điện thoại (không bắt buộc)')}
                  gap="$xs"
                >
                  <YStack gap="$xs">
                    <Label htmlFor="staff-profile-phone">{translateUi('Số điện thoại (không bắt buộc)')}</Label>
                    <Input
                      ref={phoneInput}
                      id="staff-profile-phone"
                      type="tel"
                      value={value.phone ?? ''}
                      maxLength={50}
                      disabled={busy}
                      onChangeText={(text) => change('phone', text)}
                    />
                  </YStack>
                </FieldGroup>
                {selfEmailChanged && (
                  <Text role="status">
                    {translateUi(
                      'Đổi email của bạn sẽ kết thúc phiên đăng nhập. Bạn cần đăng nhập lại bằng email mới.',
                    )}
                  </Text>
                )}
                <OperationError error={serverField ? null : error} />
                {saved && <ToastNotice tone="success">{translateUi('Đã lưu hồ sơ nhân viên.')}</ToastNotice>}
                <ContentDialogActions>
                  <XStack gap="$sm">
                    <Form.Submit type="button" flex={1} requireDirty>
                      {busy ? translateUi('Đang lưu…') : translateUi('Lưu hồ sơ')}
                    </Form.Submit>
                    <Button type="button" intent="outline" disabled={busy} onPress={onCancel}>
                      {translateUi('Hủy')}
                    </Button>
                  </XStack>
                </ContentDialogActions>
              </YStack>
            </form>
          </Form>
        </>
      )}
    </YStack>
  );
}
