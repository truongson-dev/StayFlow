import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  LoadFailedState,
  ToastNotice,
  Button,
  Field,
  FieldGroup,
  Text,
  Form,
  FormField,
  PasswordInput,
  InputOTP,
  VerifyCodeButton,
  useForm,
} from '@di/ui';
import { DesktopOverlayClose, useDraftChanges, ChoiceField, DesktopOverlay } from '@di/ui/desktop.web';
import type { HttpClient } from '@repo/shared/api';
import { translateFieldErrors } from '@repo/shared/lib';
import type { Staff } from '@repo/entities/staff';
import {
  creatableStaffRoles,
  myAccessQueryOptions,
  roleTemplatesQueryOptions,
  staffRoleLabel,
} from '@repo/entities/access';
import {
  createCreateStaffFeature,
  createStaffFieldErrors,
  createStaffFieldOrder,
  createStaffServerField,
  staffVerificationCodeError,
  type CreatedStaff,
  type CreateStaffField,
} from '@repo/features/create-staff';
import {
  staffProfileFieldErrors,
  staffProfileFieldOrder,
  staffProfileServerField,
  updateStaffProfileMutationOptions,
} from '@repo/features/update-staff-profile';
import { useActiveScope, requestError, serverFieldError } from '@/shared/lib';
import { useExistingLoginNotice } from '@/shared/ui';
import { useConsoleText } from '@/shared/i18n';

export function StaffEditor({
  client,
  sessionScope,
  accommodationId,
  getScope,
  staff,
  onClose,
  actorStaffId = null,
  actorEmail = null,
  onSessionRevoked = () => undefined,
}: {
  client: HttpClient;
  sessionScope: string;
  accommodationId: string;
  getScope: () => string | null;
  staff: Staff | null;
  onClose: () => void;
  actorStaffId?: string | null;
  actorEmail?: string | null;
  onSessionRevoked?: () => void;
}) {
  const { t, message } = useConsoleText();
  const noticeExistingLogin = useExistingLoginNotice();
  const queryClient = useQueryClient();
  const currentScope = useActiveScope(getScope);
  const feature = useMemo(
    () =>
      createCreateStaffFeature({
        client,
        queryClient,
        sessionScope,
        accommodationId,
        getSessionScope: currentScope,
      }),
    [client, queryClient, sessionScope, accommodationId, currentScope],
  );
  useEffect(() => () => feature.reset(), [feature]);
  const create = useMutation(feature.createMutationOptions);
  const challenge = useMutation({
    mutationFn: feature.requestChallenge,
    retry: false,
    gcTime: 0,
  });
  const confirm = useMutation(feature.confirmMutationOptions);
  const update = useMutation(
    updateStaffProfileMutationOptions({
      client,
      queryClient,
      sessionScope,
      accommodationId,
      getSessionScope: currentScope,
      actorStaffId,
      actorEmail,
      onSessionRevoked,
    }),
  );
  const access = useQuery({
    ...myAccessQueryOptions(client, sessionScope, accommodationId),
    enabled: !staff,
  });
  const roles = useQuery({
    ...roleTemplatesQueryOptions(client, sessionScope),
    enabled: !staff,
  });
  const eligibleRoles = access.data ? creatableStaffRoles(access.data, roles.data ?? []) : [];
  const [input, setInput] = useState({
    name: staff?.name ?? '',
    email: staff?.email ?? '',
    phone: staff?.phone ?? '',
    password: '',
    roleCode: '',
  });
  const [code, setCode] = useState('');
  const [verifying, setVerifying] = useState(false);
  const busy = create.isPending || challenge.isPending || confirm.isPending || update.isPending;
  const profile = {
    staffId: staff?.id ?? '',
    originalEmail: staff?.email,
    name: input.name,
    email: input.email,
    phone: input.phone || null,
  };
  const error = create.error ?? challenge.error ?? confirm.error ?? update.error;
  // A refused profile, create or manager challenge names its field (a taken email); the OTP step reports its own.
  const draftError = update.error ?? create.error ?? challenge.error;
  const serverField = staff ? staffProfileServerField(draftError) : createStaffServerField(draftError);
  // Edit mode validates a subset of the create fields, so one field type covers both.
  const form = useForm<CreateStaffField>({
    errors: translateFieldErrors<CreateStaffField>(
      staff
        ? staffProfileFieldErrors(profile)
        : createStaffFieldErrors(
            input,
            eligibleRoles.some((role) => role.code === input.roleCode),
          ),
      message,
    ),
    order: staff ? staffProfileFieldOrder : createStaffFieldOrder,
    values: input,
    server: serverFieldError(draftError, serverField, message),
    busy,
  });
  const verification = useForm({
    errors: translateFieldErrors(staffVerificationCodeError(code), message),
    order: ['code'],
    busy,
  });
  const labels = {
    name: t('Họ và tên'),
    email: t('Email'),
    phone: t('Số điện thoại'),
    password: t('Mật khẩu ban đầu'),
    roleCode: t('Vai trò'),
  };
  // The code cells share one label; a failed confirm focuses the first one.
  const codeInput = useRef<ComponentRef<typeof InputOTP>>(null);
  const rolesLoading = !staff && (access.isPending || roles.isPending);
  function edit(key: keyof typeof input, value: string) {
    feature.reset();
    create.reset();
    challenge.reset();
    confirm.reset();
    update.reset();
    setCode('');
    setVerifying(false);
    verification.reset();
    setInput({ ...input, [key]: value });
  }
  function done() {
    setInput({ ...input, password: '' });
    setCode('');
    feature.reset();
    create.reset();
    challenge.reset();
    confirm.reset();
    onClose();
  }
  function created(member: CreatedStaff) {
    noticeExistingLogin(member);
    done();
  }
  function save() {
    if (staff) update.mutate(profile, { onSuccess: done });
    else if (verifying) confirm.mutate(code, { onSuccess: created });
    else if (input.roleCode === 'manager')
      challenge.mutate(input, {
        onSuccess: () => {
          challenge.reset();
          setVerifying(true);
        },
      });
    else create.mutate(input, { onSuccess: created });
  }
  const dirty = useDraftChanges(input);
  return (
    // The manager code step is its own small form; the footer action submits whichever step is shown.
    <Form form={verifying ? verification : form} onSubmit={save}>
      <DesktopOverlay
        isDirty={dirty}
        closeDisabled={busy}
        showClose
        title={staff ? t('Chỉnh sửa thành viên') : t('Tạo thành viên')}
        onClose={() => {
          if (!busy) onClose();
        }}
        footer={
          <>
            <DesktopOverlayClose intent="outline" disabled={busy} onPress={onClose}>
              {t('Hủy')}
            </DesktopOverlayClose>
            <VerifyCodeButton
              verifying={confirm.isPending}
              disabled={busy || (verifying ? !feature.hasProof() : rolesLoading)}
              onPress={() => (verifying ? verification.submit(save) : form.submit(save))}
            >
              {busy
                ? t('Đang xử lý…')
                : verifying
                  ? t('Xác nhận tạo quản lý')
                  : staff
                    ? t('Lưu thay đổi')
                    : input.roleCode === 'manager'
                      ? t('Tiếp tục xác minh')
                      : t('Tạo tài khoản')}
            </VerifyCodeButton>
          </>
        }
      >
        {verifying ? (
          <>
            <Text>{t('Nhập mã 6 chữ số gửi tới email của bạn để xác nhận tạo tài khoản quản lý.')}</Text>
            <FieldGroup name="code" label={t('Mã xác nhận tạo quản lý')} control={codeInput}>
              <InputOTP
                ref={codeInput}
                segmented
                length={6}
                value={code}
                onChangeText={setCode}
                aria-label={t('Mã xác nhận tạo quản lý')}
                aria-invalid={!!verification.error('code')}
                disabled={busy}
              />
            </FieldGroup>
            <Button
              intent="outline"
              disabled={busy}
              onPress={() => {
                feature.reset();
                verification.reset();
                setVerifying(false);
                setCode('');
              }}
            >
              {t('Sửa thông tin')}
            </Button>
          </>
        ) : (
          <>
            <FormField
              disabled={busy}
              appearance="comfortable"
              label={labels.name}
              name="name"
              inputName="name"
              type="text"
              autoComplete="name"
              required
              initialValue={input.name}
              onChange={(value) => edit('name', value)}
            />
            <FormField
              disabled={busy}
              appearance="comfortable"
              label={labels.email}
              name="email"
              inputName="email"
              type="email"
              autoComplete="email"
              required
              initialValue={input.email}
              onChange={(value) => edit('email', value)}
            />
            <FormField
              disabled={busy}
              appearance="comfortable"
              label={labels.phone}
              name="phone"
              inputName="phone"
              type="tel"
              autoComplete="tel"
              value={input.phone}
              onChange={(value) => edit('phone', value.replace(/[^0-9+() .-]/g, ''))}
            />
            {!staff && (
              <>
                <Field
                  label={labels.password}
                  name="password"
                  required
                  hint={t('6–128 ký tự, có chữ và số. Thành viên có thể đổi sau khi đăng nhập.')}
                >
                  {({ id, describedBy, invalid, required }) => (
                    <PasswordInput
                      id={id}
                      name="password"
                      appearance="desktop"
                      autoComplete="new-password"
                      aria-describedby={describedBy}
                      aria-invalid={invalid}
                      aria-required={required}
                      value={input.password}
                      onChangeText={(value) => edit('password', value)}
                      disabled={busy}
                      showPasswordLabel={t('Hiện mật khẩu')}
                      hidePasswordLabel={t('Ẩn mật khẩu')}
                    />
                  )}
                </Field>
                <ChoiceField
                  label={labels.roleCode}
                  name="roleCode"
                  required
                  value={input.roleCode}
                  onValueChange={(value) => edit('roleCode', value)}
                  disabled={busy}
                  options={[
                    { value: '', label: t('Chọn vai trò') },
                    ...eligibleRoles.map((role) => {
                      const label = staffRoleLabel(role.code);
                      return { value: role.code, label: label ? message(label) : role.name };
                    }),
                  ]}
                />
                {(access.isPending || roles.isPending) && <Text>{t('Đang tải vai trò…')}</Text>}
                {(access.isError || roles.isError) && (
                  <>
                    <ToastNotice
                      tone="error"
                      action={{
                        label: t('Thử lại'),
                        onPress: () => void Promise.all([access.refetch(), roles.refetch()]),
                      }}
                      eventKey={access.error}
                    >
                      {t('Không tải được quyền tạo thành viên.')}
                    </ToastNotice>
                    <LoadFailedState
                      message={t('Chưa tải được vai trò.')}
                      onRetry={() => void Promise.all([access.refetch(), roles.refetch()])}
                    />
                  </>
                )}
              </>
            )}
          </>
        )}
        {!!error && !(serverField && error === draftError) && (
          <ToastNotice tone="error" eventKey={error}>
            {message(
              requestError(error, { verification: !!error && error !== create.error && error !== update.error }),
            )}
          </ToastNotice>
        )}
      </DesktopOverlay>
    </Form>
  );
}
