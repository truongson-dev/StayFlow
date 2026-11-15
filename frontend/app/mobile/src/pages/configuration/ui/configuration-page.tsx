import { useEffect, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  Button,
  Field,
  Form,
  FormSection,
  Input,
  LoadFailedState,
  LoadingSkeleton,
  Stack,
  Switch,
  Text,
  ToastNotice,
  XStack,
  useForm,
} from '../../../shared/mobile-ui';
import { ContentDialog } from '@di/ui/option-dialog.native';
import { configurationDetailQueryOptions } from '@repo/entities/configuration';
import { taskSlaFieldErrors, type ConfigureBusinessPolicyFeature } from '@repo/features/configure-business-policy';
import { systemFlagFieldErrors, type createConfigureSystemFlagFeature } from '@repo/features/configure-system-flag';
import type { HttpClient } from '@repo/shared/api';
import { translateFieldErrors } from '@repo/shared/lib';
import { useMobileText } from '../../../shared/lib';

type ConfigurationRights = { create: boolean; update: boolean; delete: boolean };
type SystemFlagFeature = ReturnType<typeof createConfigureSystemFlagFeature>;

export function ConfigurationPage({
  dependencies,
  canReadBusiness,
  canReadSystem,
  businessFeature,
  systemFeature,
  businessRights,
  systemRights,
  onModeChange,
}: {
  dependencies: { client: HttpClient; sessionScope: string; accommodationId: string };
  canReadBusiness: boolean;
  canReadSystem: boolean;
  businessFeature?: ConfigureBusinessPolicyFeature;
  systemFeature?: SystemFlagFeature;
  businessRights: ConfigurationRights;
  systemRights: ConfigurationRights;
  onModeChange?: () => void;
}) {
  const { client, sessionScope, accommodationId } = dependencies;
  const { t, message, errorText } = useMobileText();
  const business = useQuery({
    ...configurationDetailQueryOptions(client, sessionScope, accommodationId, 'business-policies', 'task.sla'),
    enabled: canReadBusiness,
  });
  const system = useQuery({
    ...configurationDetailQueryOptions(
      client,
      sessionScope,
      accommodationId,
      'system-flags',
      'task.sla.reminder_enabled',
    ),
    enabled: canReadSystem,
  });
  const [reminder, setReminder] = useState<string | null>(null);
  const [escalation, setEscalation] = useState<string | null>(null);
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [operation, setOperation] = useState<'save' | 'reset' | null>(null);
  const [saved, setSaved] = useState(false);

  const reminderText = reminder ?? String(business.data?.value?.reminderMinutes ?? '');
  const escalationText = escalation ?? String(business.data?.value?.escalationMinutes ?? '');
  const effectiveEnabled = enabled ?? system.data?.enabled ?? null;
  const businessEditable = Boolean(
    businessFeature && business.data && (business.data.stored ? businessRights.update : businessRights.create),
  );
  const systemEditable = Boolean(
    systemFeature && system.data && (system.data.stored ? systemRights.update : systemRights.create),
  );
  const businessDirty = Boolean(
    businessEditable &&
    business.data &&
    (reminderText !== String(business.data.value?.reminderMinutes ?? '') ||
      escalationText !== String(business.data.value?.escalationMinutes ?? '')),
  );
  const systemDirty = Boolean(systemEditable && system.data && effectiveEnabled !== system.data.enabled);
  const dirty = businessDirty || systemDirty;

  const requestBusiness = useMutation({
    ...(businessFeature
      ? business.data?.stored
        ? businessFeature.updateMutationOptions
        : businessFeature.createMutationOptions
      : {
          mutationFn: async () => {
            throw new Error('Business configuration is not available.');
          },
        }),
  });
  const requestSystem = useMutation({
    ...(systemFeature
      ? system.data?.stored
        ? systemFeature.updateMutationOptions
        : systemFeature.createMutationOptions
      : {
          mutationFn: async () => {
            throw new Error('System configuration is not available.');
          },
        }),
  });
  const deleteBusiness = useMutation({
    retry: false,
    mutationFn: async (input: void, context) => {
      if (!businessFeature) throw new Error('Business configuration is not available.');
      return businessFeature.deleteMutationOptions.mutationFn!(input, context);
    },
  });
  const deleteSystem = useMutation({
    retry: false,
    mutationFn: async (input: void, context) => {
      if (!systemFeature) throw new Error('System configuration is not available.');
      return systemFeature.deleteMutationOptions.mutationFn!(input, context);
    },
  });
  const busy =
    requestBusiness.isPending || requestSystem.isPending || deleteBusiness.isPending || deleteSystem.isPending;
  const requestError = requestBusiness.error ?? requestSystem.error ?? deleteBusiness.error ?? deleteSystem.error;
  const clientErrors = {
    ...(businessEditable ? translateFieldErrors(taskSlaFieldErrors(reminderText, escalationText), message) : {}),
    ...(systemEditable ? translateFieldErrors(systemFlagFieldErrors(effectiveEnabled), message) : {}),
  };
  const form = useForm({
    errors: clientErrors,
    order: ['enabled', 'reminderMinutes', 'escalationMinutes'] as const,
    values: { enabled: effectiveEnabled, reminderMinutes: reminderText, escalationMinutes: escalationText },
    busy,
    dirty,
  });
  const canResetBusiness = Boolean(businessFeature && business.data?.stored && businessRights.delete);
  const canResetSystem = Boolean(systemFeature && system.data?.stored && systemRights.delete);
  const canReset = canResetBusiness || canResetSystem;

  function clearRequestState() {
    setSaved(false);
    requestBusiness.reset();
    requestSystem.reset();
    deleteBusiness.reset();
    deleteSystem.reset();
  }

  function finish() {
    setOperation(null);
    setReminder(null);
    setEscalation(null);
    setEnabled(null);
    setSaved(true);
    form.reset();
    onModeChange?.();
  }

  async function save() {
    const commands: Promise<unknown>[] = [];
    if (businessDirty)
      commands.push(
        requestBusiness.mutateAsync({
          value: { reminderMinutes: Number(reminderText), escalationMinutes: Number(escalationText) },
        }),
      );
    if (systemDirty && effectiveEnabled !== null)
      commands.push(requestSystem.mutateAsync({ enabled: effectiveEnabled }));
    try {
      await Promise.all(commands);
      finish();
    } catch {
      // The request state keeps the dialog open with a retryable error.
    }
  }

  async function resetToDefaults() {
    const commands: Promise<unknown>[] = [];
    if (canResetBusiness) commands.push(deleteBusiness.mutateAsync());
    if (canResetSystem) commands.push(deleteSystem.mutateAsync());
    try {
      await Promise.all(commands);
      finish();
    } catch {
      // The request state keeps the dialog open with a retryable error.
    }
  }

  useEffect(
    () => () => {
      businessFeature?.reset();
      systemFeature?.reset();
    },
    [businessFeature, systemFeature],
  );

  const pending = (canReadBusiness && business.isPending) || (canReadSystem && system.isPending);
  const failed = business.error ?? system.error;
  const hasData = Boolean(business.data || system.data);

  return (
    <Stack paddingHorizontal="$lg" paddingTop={12} paddingBottom={24} gap={20} flexGrow={1}>
      {saved && <ToastNotice tone="success">{t('Đã cập nhật cấu hình.')}</ToastNotice>}
      {failed && (
        <ToastNotice
          tone="error"
          eventKey={failed}
          action={{
            label: t('Tải lại cấu hình'),
            onPress: () => {
              if (business.isError) void business.refetch();
              if (system.isError) void system.refetch();
            },
          }}
        >
          {errorText(failed)}
        </ToastNotice>
      )}
      {pending && !hasData && <LoadingSkeleton rows={5} />}
      {failed && !hasData && (
        <LoadFailedState
          message={t('Chưa tải được cấu hình.')}
          onRetry={() => {
            if (canReadBusiness) void business.refetch();
            if (canReadSystem) void system.refetch();
          }}
        />
      )}
      {hasData && (
        <Form
          form={form}
          onSubmit={() => {
            clearRequestState();
            setOperation('save');
          }}
        >
          <Stack gap={20}>
            <FormSection title={t('Thời gian xử lý yêu cầu')}>
              <Stack
                padding={16}
                gap={18}
                borderRadius={16}
                borderWidth={0.5}
                borderColor="$operationsCardBorderThemed"
                backgroundColor="$surfaceWhiteThemed"
              >
                {canReadSystem && system.data && (
                  <Field
                    name="enabled"
                    label={t('Thông báo nhắc việc')}
                    hint={t('Gửi nhắc nhở khi yêu cầu chưa được nhận')}
                  >
                    {({ id, ref, invalid, describedBy }) =>
                      systemEditable ? (
                        <XStack minHeight={48} alignItems="center" justifyContent="space-between" gap={16}>
                          <XStack
                            height={28}
                            paddingHorizontal={10}
                            gap={6}
                            alignItems="center"
                            borderRadius={14}
                            backgroundColor={
                              effectiveEnabled ? '$operationsSelectionSurfaceThemed' : '$operationsSurfacePaleThemed'
                            }
                          >
                            <Stack
                              width={6}
                              height={6}
                              borderRadius={3}
                              backgroundColor={effectiveEnabled ? '$mobileActionLink' : '$mobileTextTertiary'}
                            />
                            <Text
                              fontSize={13}
                              lineHeight={18}
                              fontWeight="600"
                              color={effectiveEnabled ? '$mobileActionLink' : '$mobileTextSecondary'}
                            >
                              {effectiveEnabled ? t('Bật') : t('Tắt')}
                            </Text>
                          </XStack>
                          <Switch
                            ref={ref as never}
                            id={id}
                            unstyled
                            width={44}
                            height={26}
                            padding={2}
                            borderRadius={13}
                            borderWidth={1}
                            borderColor={effectiveEnabled ? '$mobileActionLink' : '$mobileBorderSelected'}
                            checked={effectiveEnabled ?? false}
                            disabled={busy}
                            pressStyle={{ opacity: 0.88 }}
                            disabledStyle={{ opacity: 0.55 }}
                            aria-invalid={invalid || undefined}
                            aria-describedby={describedBy}
                            accessibilityLabel={t('Thông báo nhắc việc')}
                            backgroundColor={
                              effectiveEnabled ? '$mobileActionLink' : '$operationsInactiveSurfaceThemed'
                            }
                            onCheckedChange={(value) => {
                              clearRequestState();
                              setEnabled(value);
                            }}
                          >
                            <Switch.Thumb
                              width={20}
                              height={20}
                              borderRadius={10}
                              borderWidth={0.5}
                              borderColor="$mobileBorderMuted"
                              backgroundColor="$surfaceWhiteLiteral"
                              shadowColor="$mobileActionLink"
                              shadowOffset={{ width: 0, height: 1 }}
                              shadowOpacity={0.16}
                              shadowRadius={2}
                              elevation={2}
                            />
                          </Switch>
                        </XStack>
                      ) : (
                        <Text id={id} fontSize={15} lineHeight={20} fontWeight="600" color="$mobileTextPrimary">
                          {effectiveEnabled ? t('Bật') : t('Tắt')}
                        </Text>
                      )
                    }
                  </Field>
                )}
                {canReadBusiness && business.data && (
                  <>
                    <Field name="reminderMinutes" label={t('Nhắc nhận việc sau (phút)')}>
                      {({ id, ref, invalid, describedBy }) =>
                        businessEditable ? (
                          <XStack minHeight={48} alignItems="center" gap={12}>
                            <Input
                              ref={ref as never}
                              id={id}
                              flex={1}
                              value={reminderText}
                              keyboardType="number-pad"
                              disabled={busy}
                              borderColor="$mobileActionLink"
                              backgroundColor="$operationsSurfacePaleThemed"
                              color="$mobileActionLink"
                              fontWeight="600"
                              focusStyle={{
                                borderColor: '$mobileActionLink',
                                backgroundColor: '$surfaceWhiteThemed',
                              }}
                              aria-invalid={invalid || undefined}
                              aria-describedby={describedBy}
                              accessibilityLabel={t('Số phút trước khi nhắc nhận việc')}
                              onChangeText={(value) => {
                                clearRequestState();
                                setReminder(value);
                              }}
                            />
                            <Text width={38} fontSize={14} lineHeight={20} color="$mobileTextSecondary">
                              {t('phút')}
                            </Text>
                          </XStack>
                        ) : (
                          <Text id={id} fontSize={15} lineHeight={20} fontWeight="600" color="$mobileTextPrimary">
                            {t('{0} phút', business.data.value?.reminderMinutes ?? '—')}
                          </Text>
                        )
                      }
                    </Field>
                    <Field name="escalationMinutes" label={t('Chuyển lễ tân sau (phút)')}>
                      {({ id, ref, invalid, describedBy }) =>
                        businessEditable ? (
                          <XStack minHeight={48} alignItems="center" gap={12}>
                            <Input
                              ref={ref as never}
                              id={id}
                              flex={1}
                              value={escalationText}
                              keyboardType="number-pad"
                              disabled={busy}
                              borderColor="$mobileActionLink"
                              backgroundColor="$operationsSurfacePaleThemed"
                              color="$mobileActionLink"
                              fontWeight="600"
                              focusStyle={{
                                borderColor: '$mobileActionLink',
                                backgroundColor: '$surfaceWhiteThemed',
                              }}
                              aria-invalid={invalid || undefined}
                              aria-describedby={describedBy}
                              accessibilityLabel={t('Số phút trước khi chuyển lễ tân')}
                              onChangeText={(value) => {
                                clearRequestState();
                                setEscalation(value);
                              }}
                            />
                            <Text width={38} fontSize={14} lineHeight={20} color="$mobileTextSecondary">
                              {t('phút')}
                            </Text>
                          </XStack>
                        ) : (
                          <Text id={id} fontSize={15} lineHeight={20} fontWeight="600" color="$mobileTextPrimary">
                            {t('{0} phút', business.data.value?.escalationMinutes ?? '—')}
                          </Text>
                        )
                      }
                    </Field>
                  </>
                )}
                {canReset && (
                  <Stack paddingTop={4} borderTopWidth={0.5} borderColor="$operationsCardBorderThemed">
                    <Button
                      intent="ghost"
                      alignSelf="flex-start"
                      disabled={busy}
                      onPress={() => {
                        clearRequestState();
                        setOperation('reset');
                      }}
                    >
                      {t('Khôi phục mặc định')}
                    </Button>
                  </Stack>
                )}
              </Stack>
            </FormSection>

            {(businessEditable || systemEditable) && (
              <Form.Submit requireDirty width="100%" minHeight={48} busyLabel={t('Đang lưu…')}>
                {t('Lưu cấu hình')}
              </Form.Submit>
            )}
          </Stack>
        </Form>
      )}

      {operation && (
        <ContentDialog
          title={operation === 'reset' ? t('Xác nhận khôi phục mặc định') : t('Xác nhận lưu cấu hình')}
          onClose={() => {
            if (!busy) setOperation(null);
          }}
          footer={
            <XStack gap={8}>
              <Button intent="ghost" disabled={busy} onPress={() => setOperation(null)}>
                {t('Quay lại')}
              </Button>
              <Button
                flex={1}
                disabled={busy}
                onPress={() => void (operation === 'reset' ? resetToDefaults() : save())}
              >
                {busy ? t('Đang lưu…') : t('Xác nhận')}
              </Button>
            </XStack>
          }
        >
          {requestError && (
            <ToastNotice tone="error" eventKey={requestError}>
              {errorText(requestError)}
            </ToastNotice>
          )}
          {operation === 'reset' ? (
            <Text fontSize={14}>{t('Cấu hình riêng của khách sạn sẽ được bỏ và thay bằng giá trị mặc định.')}</Text>
          ) : (
            <Stack gap={6}>
              {businessDirty && (
                <Text fontSize={14}>
                  {t('Nhắc sau {0} phút; chuyển lễ tân sau {1} phút.', Number(reminderText), Number(escalationText))}
                </Text>
              )}
              {systemDirty && (
                <Text fontSize={14}>
                  {effectiveEnabled ? t('Bật nhắc nhận công việc.') : t('Tắt nhắc nhận công việc.')}
                </Text>
              )}
            </Stack>
          )}
        </ContentDialog>
      )}
    </Stack>
  );
}
