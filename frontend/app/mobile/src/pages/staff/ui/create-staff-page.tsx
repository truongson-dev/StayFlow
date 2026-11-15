import { useEffect, useState, useRef, type ComponentRef } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  ToastNotice,
  Button,
  FormField,
  Field,
  FieldGroup,
  FormScope,
  SelectField,
  Input,
  InputOTP,
  PasswordInput,
  LoadFailedState,
  LoadingSkeleton,
  Stack,
  Text,
  VerifyCodeButton,
  useAppToast,
  useForm,
} from '../../../shared/mobile-ui';
import { creatableStaffRoles, roleTemplatesQueryOptions, staffRoleLabel, type MyAccess } from '@repo/entities/access';
import { translateFieldErrors } from '@repo/shared/lib';
import {
  createStaffFieldErrors,
  createStaffFieldOrder,
  createStaffServerField,
  staffVerificationCodeError,
  type CreatedStaff,
  type CreateStaffDependencies,
  type createCreateStaffFeature,
} from '@repo/features/create-staff';
import { useMobileText } from '../../../shared/lib';

export function CreateStaffPage({
  dependencies,
  feature,
  access,
  onCreated,
}: {
  dependencies: CreateStaffDependencies;
  feature: ReturnType<typeof createCreateStaffFeature>;
  access: MyAccess;
  onCreated: (staff: CreatedStaff) => void;
}) {
  const { t, message, errorText } = useMobileText();
  const toast = useAppToast();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [roleCode, setRole] = useState('');
  const [code, setCode] = useState('');
  const [verifying, setVerifying] = useState(false);
  const roles = useQuery(roleTemplatesQueryOptions(dependencies.client, dependencies.sessionScope));
  const create = useMutation(feature.createMutationOptions);
  const challenge = useMutation({ mutationFn: feature.requestChallenge, retry: false, gcTime: 0 });
  const confirm = useMutation(feature.confirmMutationOptions);
  useEffect(() => () => feature.reset(), [feature]);
  const busy = create.isPending || challenge.isPending || confirm.isPending;
  const input = { name, email, phone: phone.trim() || null, password, roleCode };
  const eligibleRoles = creatableStaffRoles(access, roles.data ?? []);
  // A refused create or manager challenge names its field (a taken email); the code step reports its own.
  const draftError = create.error ?? challenge.error;
  const serverField = createStaffServerField(draftError);
  const form = useForm({
    errors: translateFieldErrors(
      createStaffFieldErrors(
        { name, email, phone, password, roleCode },
        eligibleRoles.some((role) => role.code === roleCode),
      ),
      message,
    ),
    order: createStaffFieldOrder,
    values: { name, email, phone, password, roleCode },
    server: draftError && serverField ? { field: serverField, message: errorText(draftError) } : null,
    busy,
  });
  const codeInput = useRef<ComponentRef<typeof Input>>(null);
  const verification = useForm({
    errors: translateFieldErrors(staffVerificationCodeError(code), message),
    order: ['code'],
    busy,
  });
  function created(staff: CreatedStaff) {
    // Said from the event: the screen closes with the new member.
    if (staff.usesExistingLogin)
      toast.show({
        id: 'existing-login',
        tone: 'info',
        message: t('Email này đã có tài khoản StayFlow. Người dùng đăng nhập bằng mật khẩu hiện có.'),
      });
    setPassword('');
    setCode('');
    feature.reset();
    create.reset();
    challenge.reset();
    confirm.reset();
    onCreated(staff);
  }
  function edit(setValue: (value: string) => void, value: string) {
    feature.reset();
    create.reset();
    challenge.reset();
    confirm.reset();
    setCode('');
    setVerifying(false);
    verification.reset();
    setValue(value);
  }
  return (
    <Stack
      flex={1}
      minHeight={0}
      paddingHorizontal="$lg"
      paddingVertical={12}
      gap={12}
      backgroundColor="$surfaceWhiteThemed"
    >
      {verifying ? (
        <>
          <Text>{t('Xác nhận tạo tài khoản quản lý bằng mã 6 chữ số được gửi đến email của bạn.')}</Text>
          <FormScope form={verification}>
            <FieldGroup control={codeInput} name="code" label={t('Mã xác nhận tạo quản lý')}>
              <InputOTP
                ref={codeInput}
                segmented
                $theme-dark={{ backgroundColor: '$gray4' }}
                length={6}
                value={code}
                onChangeText={setCode}
                disabled={busy}
                aria-label={t('Mã xác nhận tạo quản lý')}
              />
            </FieldGroup>
          </FormScope>
          <VerifyCodeButton
            verifying={confirm.isPending}
            disabled={busy || !feature.hasProof()}
            onPress={() => verification.submit(() => confirm.mutate(code, { onSuccess: created }))}
          >
            {t('Xác nhận tạo quản lý')}
          </VerifyCodeButton>
          <Button
            intent="ghost"
            disabled={busy}
            onPress={() => {
              feature.reset();
              verification.reset();
              setVerifying(false);
              setCode('');
            }}
          >
            {t('Quay lại thông tin')}
          </Button>
        </>
      ) : (
        <FormScope form={form}>
          <Stack gap={8}>
            <FormField
              appearance="comfortable"
              label={t('Họ và tên')}
              name="name"
              required
              value={name}
              onChange={(value) => edit(setName, value)}
              disabled={busy}
              autoCapitalize="words"
            />
            <FormField
              appearance="comfortable"
              label={t('Email công việc')}
              accessibilityLabel={t('Email nhân viên')}
              name="email"
              type="email"
              required
              value={email}
              onChange={(value) => edit(setEmail, value)}
              disabled={busy}
            />
            <FormField
              appearance="comfortable"
              label={t('Số điện thoại (không bắt buộc)')}
              accessibilityLabel={t('Số điện thoại')}
              name="phone"
              type="tel"
              value={phone}
              onChange={(value) => edit(setPhone, value)}
              disabled={busy}
            />
            <Field label={t('Mật khẩu ban đầu')} name="password" required hint={t('Từ 6 đến 128 ký tự, có chữ và số.')}>
              {({ id, describedBy, invalid, ref }) => (
                <PasswordInput
                  ref={ref}
                  id={id}
                  appearance="desktop"
                  aria-describedby={describedBy}
                  aria-invalid={invalid}
                  accessibilityLabel={t('Mật khẩu ban đầu')}
                  value={password}
                  onChangeText={(value) => edit(setPassword, value)}
                  disabled={busy}
                  showPasswordLabel={t('Hiện mật khẩu')}
                  hidePasswordLabel={t('Ẩn mật khẩu')}
                  autoCapitalize="none"
                  autoCorrect={false}
                />
              )}
            </Field>
            <Field label={t('Vai trò')} name="roleCode" required>
              {({ id, invalid }) => (
                <SelectField
                  id={id}
                  invalid={invalid}
                  appearance="desktop"
                  accessibilityLabel={t('Vai trò')}
                  value={roleCode}
                  disabled={busy}
                  onValueChange={(value) => edit(setRole, value)}
                  options={[
                    { value: '', label: t('Chọn vai trò') },
                    ...eligibleRoles.map((role) => {
                      const label = staffRoleLabel(role.code);
                      return { value: role.code, label: label ? message(label) : role.name };
                    }),
                  ]}
                />
              )}
            </Field>
            {roles.isPending && <LoadingSkeleton />}
            {roles.isError && (
              <ToastNotice
                tone="error"
                eventKey={roles.error}
                action={{
                  label: t('Tải lại vai trò'),
                  onPress: () => {
                    void roles.refetch();
                  },
                }}
              >
                {errorText(roles.error)}
              </ToastNotice>
            )}
            {roles.isError && !roles.data && (
              <LoadFailedState message={t('Chưa tải được vai trò.')} onRetry={() => void roles.refetch()} />
            )}
            {roles.isSuccess && eligibleRoles.length === 0 && (
              <Text color="$muted">{t('Không có vai trò nào nằm trong phạm vi bạn được cấp.')}</Text>
            )}
            {roleCode && (
              <Stack
                padding={12}
                paddingHorizontal="$md"
                gap={4}
                backgroundColor="$surfaceWhiteThemed"
                borderWidth={1}
                borderColor="$operationsBorderThemed"
                borderRadius="$surface"
              >
                <Text fontSize={12} lineHeight={18} fontWeight="600" color="$mobileTextPrimary">
                  {t('Quyền ban đầu')}
                </Text>
                <Text fontSize={12} lineHeight={16} color="$mobileTextSecondary">
                  {t(
                    '{0} quyền theo vai trò đã chọn',
                    eligibleRoles.find((role) => role.code === roleCode)?.permissionCodes.length ?? 0,
                  )}
                </Text>
              </Stack>
            )}
            <Button
              alignSelf="flex-end"
              disabled={busy}
              onPress={() =>
                form.submit(() => {
                  if (roleCode === 'manager')
                    challenge.mutate(input, {
                      onSuccess: () => {
                        challenge.reset();
                        setVerifying(true);
                      },
                    });
                  else create.mutate(input, { onSuccess: created });
                })
              }
            >
              {busy ? t('Đang xử lý…') : roleCode === 'manager' ? t('Tiếp tục xác minh') : t('Tạo nhân viên')}
            </Button>
          </Stack>
        </FormScope>
      )}
      {(confirm.error || (draftError && !serverField)) && (
        <ToastNotice tone="error" eventKey={confirm.error ?? create.error ?? challenge.error}>
          {confirm.error ? errorText(confirm.error, 'verification') : errorText(create.error ?? challenge.error)}
        </ToastNotice>
      )}
    </Stack>
  );
}
