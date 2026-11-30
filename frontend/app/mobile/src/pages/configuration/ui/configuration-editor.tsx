import { useEffect, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  ToastNotice,
  Button,
  Field,
  Form,
  Input,
  FormSection,
  SelectField,
  LoadFailedState,
  LoadingSkeleton,
  Stack,
  Text,
  XStack,
  useForm,
} from '@di/ui';
import { ContentDialog } from '@di/ui/option-dialog.native';
import { configurationDetailQueryOptions } from '@repo/entities/configuration';
import {
  taskSlaFieldErrors,
  type BusinessPolicyDependencies,
  type createConfigureBusinessPolicyFeature,
} from '@repo/features/configure-business-policy';
import { systemFlagFieldErrors, type createConfigureSystemFlagFeature } from '@repo/features/configure-system-flag';
import { translateFieldErrors, type FieldErrors } from '@repo/shared/lib';
import { useMobileText } from '../../../shared/lib';

type Props = {
  dependencies: BusinessPolicyDependencies;
  rights: { create: boolean; update: boolean; delete: boolean };
  onModeChange: () => void;
} & (
  | { kind: 'business'; feature: ReturnType<typeof createConfigureBusinessPolicyFeature> }
  | { kind: 'system'; feature: ReturnType<typeof createConfigureSystemFlagFeature> }
);

export function ConfigurationEditor(props: Props) {
  const { dependencies, feature, rights } = props;
  const { client, sessionScope, accommodationId } = dependencies;
  const { t, message, errorText } = useMobileText();
  const business = props.kind === 'business';
  const query = useQuery(
    configurationDetailQueryOptions(
      client,
      sessionScope,
      accommodationId,
      business ? 'business-policies' : 'system-flags',
      business ? 'task.sla' : 'task.sla.reminder_enabled',
    ),
  );
  const [reminder, setReminder] = useState<string | null>(null);
  const [escalation, setEscalation] = useState<string | null>(null);
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [operation, setOperation] = useState<'save' | 'reset' | null>(null);
  const reminderText = reminder ?? String(query.data?.value?.reminderMinutes ?? '');
  const escalationText = escalation ?? String(query.data?.value?.escalationMinutes ?? '');
  const sla = { reminderMinutes: Number(reminderText), escalationMinutes: Number(escalationText) };
  const effectiveEnabled = enabled ?? query.data?.enabled ?? null;
  const fieldErrors: FieldErrors<'reminderMinutes' | 'escalationMinutes' | 'enabled'> = business
    ? taskSlaFieldErrors(reminderText, escalationText)
    : systemFlagFieldErrors(effectiveEnabled);
  const requestBusiness = useMutation({
    ...(props.kind === 'business'
      ? query.data?.stored
        ? props.feature.updateMutationOptions
        : props.feature.createMutationOptions
      : {}),
    onSuccess: finish,
    onError: props.onModeChange,
  });
  const requestSystem = useMutation({
    ...(props.kind === 'system'
      ? query.data?.stored
        ? props.feature.updateMutationOptions
        : props.feature.createMutationOptions
      : {}),
    onSuccess: finish,
    onError: props.onModeChange,
  });
  const requestDelete = useMutation({
    retry: false,
    mutationFn: async (input: void, context) => feature.deleteMutationOptions.mutationFn!(input, context),
    onSuccess: finish,
    onError: props.onModeChange,
  });
  const request = business ? requestBusiness : requestSystem;
  function requestSave() {
    if (!query.data) return;
    requestDelete.reset();
    if (business) requestBusiness.mutate({ value: sla });
    else if (effectiveEnabled !== null) requestSystem.mutate({ enabled: effectiveEnabled });
  }
  useEffect(() => () => feature.reset(), [feature]);
  const busy = request.isPending || requestDelete.isPending;
  const form = useForm({
    errors: translateFieldErrors(fieldErrors, message),
    order: ['reminderMinutes', 'escalationMinutes', 'enabled'],
    busy,
  });
  const canSave = query.data?.stored ? rights.update : rights.create;
  function resetDraft() {
    feature.reset();
    setOperation(null);
    requestBusiness.reset();
    requestSystem.reset();
    requestDelete.reset();
  }
  function finish() {
    setOperation(null);
    setReminder(null);
    setEscalation(null);
    setEnabled(null);
    feature.reset();
    props.onModeChange();
  }
  return (
    <Stack paddingHorizontal="$lg" paddingVertical={8} gap={10}>
      {!operation && (request.error || requestDelete.error) && (
        <ToastNotice tone="error" eventKey={request.error ?? requestDelete.error}>
          {errorText(request.error ?? requestDelete.error)}
        </ToastNotice>
      )}
      {(request.isSuccess || requestDelete.isSuccess) && (
        <ToastNotice tone="success">{t('Đã cập nhật cấu hình.')}</ToastNotice>
      )}
      {query.isPending && <LoadingSkeleton />}
      {query.isError && (
        <ToastNotice
          tone="error"
          eventKey={query.error}
          action={{
            label: t('Tải lại cấu hình'),
            onPress: () => {
              void query.refetch();
            },
          }}
        >
          {errorText(query.error)}
        </ToastNotice>
      )}
      {query.isError && !query.data && (
        <LoadFailedState message={t('Chưa tải được cấu hình.')} onRetry={() => void query.refetch()} />
      )}
      {query.data && (
        <FormSection
          title={business ? t('Thời gian xử lý yêu cầu') : t('Nhắc nhận công việc')}
          description={query.data.stored ? t('Đang dùng cấu hình của khách sạn') : t('Đang dùng cấu hình mặc định')}
        >
          {canSave ? (
            <Form
              form={form}
              onSubmit={() => {
                setOperation('save');
                props.onModeChange();
              }}
            >
              <Stack gap={12}>
                {business ? (
                  <>
                    <Field name="reminderMinutes" label={t('Nhắc nhận việc sau (phút)')}>
                      {({ id, ref, invalid }) => (
                        <Input
                          ref={ref as never}
                          id={id}
                          aria-invalid={invalid}
                          appearance="desktop"
                          accessibilityLabel={t('Số phút trước khi nhắc nhận việc')}
                          value={reminderText}
                          keyboardType="number-pad"
                          disabled={busy}
                          onChangeText={(value) => {
                            resetDraft();
                            setReminder(value);
                          }}
                        />
                      )}
                    </Field>
                    <Field name="escalationMinutes" label={t('Chuyển lễ tân sau (phút)')}>
                      {({ id, ref, invalid }) => (
                        <Input
                          ref={ref as never}
                          id={id}
                          aria-invalid={invalid}
                          appearance="desktop"
                          accessibilityLabel={t('Số phút trước khi chuyển lễ tân')}
                          value={escalationText}
                          keyboardType="number-pad"
                          disabled={busy}
                          onChangeText={(value) => {
                            resetDraft();
                            setEscalation(value);
                          }}
                        />
                      )}
                    </Field>
                  </>
                ) : (
                  <Field
                    name="enabled"
                    label={t('Nhắc nhận công việc')}
                    hint={t('Gửi nhắc nhở khi yêu cầu chưa được nhận')}
                  >
                    {({ id, invalid }) => (
                      <SelectField
                        id={id}
                        invalid={invalid}
                        appearance="desktop"
                        accessibilityLabel={t('Nhắc nhận công việc')}
                        value={effectiveEnabled === null ? '' : String(effectiveEnabled)}
                        options={[
                          ...(effectiveEnabled === null ? [{ value: '', label: '—' }] : []),
                          { value: 'true', label: t('Bật') },
                          { value: 'false', label: t('Tắt') },
                        ]}
                        disabled={busy}
                        onValueChange={(value) => {
                          if (value !== 'true' && value !== 'false') return;
                          resetDraft();
                          setEnabled(value === 'true');
                        }}
                      />
                    )}
                  </Field>
                )}
                <Form.Submit alignSelf="flex-end">{t('Lưu cấu hình')}</Form.Submit>
              </Stack>
            </Form>
          ) : business && query.data.value ? (
            <Stack gap={6}>
              <Text fontSize={14}>{t('Nhắc sau {0} phút', query.data.value.reminderMinutes)}</Text>
              <Text fontSize={14}>{t('Chuyển lễ tân sau {0} phút', query.data.value.escalationMinutes)}</Text>
            </Stack>
          ) : !business && query.data.enabled !== null ? (
            <Text fontSize={14}>{query.data.enabled ? t('Đang bật nhắc việc') : t('Đang tắt nhắc việc')}</Text>
          ) : null}
          {rights.delete && query.data.stored && (
            <Button
              intent="ghost"
              alignSelf="flex-start"
              disabled={busy}
              onPress={() => {
                request.reset();
                setOperation('reset');
                props.onModeChange();
              }}
            >
              {t('Khôi phục mặc định')}
            </Button>
          )}
          {operation && (
            <ContentDialog
              title={operation === 'reset' ? t('Xác nhận khôi phục mặc định') : t('Xác nhận lưu cấu hình')}
              onClose={() => {
                if (!busy) resetDraft();
              }}
              footer={
                <XStack gap={8}>
                  <Button intent="ghost" disabled={busy} onPress={resetDraft}>
                    {t('Quay lại')}
                  </Button>
                  <Button
                    flex={1}
                    disabled={busy || (operation === 'reset' ? !rights.delete : !canSave)}
                    onPress={() => (operation === 'reset' ? requestDelete.mutate() : requestSave())}
                  >
                    {busy ? t('Đang lưu…') : t('Xác nhận')}
                  </Button>
                </XStack>
              }
            >
              {(request.error || requestDelete.error) && (
                <ToastNotice tone="error" eventKey={request.error ?? requestDelete.error}>
                  {errorText(request.error ?? requestDelete.error)}
                </ToastNotice>
              )}
              <Text fontSize={14}>
                {operation === 'reset'
                  ? t('Cấu hình riêng của khách sạn sẽ được bỏ và thay bằng giá trị mặc định.')
                  : business
                    ? t('Nhắc sau {0} phút; chuyển lễ tân sau {1} phút.', sla.reminderMinutes, sla.escalationMinutes)
                    : effectiveEnabled
                      ? t('Bật nhắc nhận công việc.')
                      : t('Tắt nhắc nhận công việc.')}
              </Text>
            </ContentDialog>
          )}
        </FormSection>
      )}
    </Stack>
  );
}
