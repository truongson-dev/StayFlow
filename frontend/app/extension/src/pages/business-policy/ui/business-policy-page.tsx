import { translateMessage, translateUi, useUiLanguage } from '@/shared/lib';
import { useNavigationState, type NavigationReporter } from '@/shared/lib';
import { useEffect, useState } from 'react';
import { useQuery, useMutation } from '@tanstack/react-query';
import { Button, FieldGroup, Form, Input, Label, Text, XStack, YStack, useForm } from '@di/ui';
import { configurationDetailQueryOptions } from '@repo/entities/configuration';
import {
  businessPolicyFieldErrors,
  type createConfigureBusinessPolicyFeature,
  type BusinessPolicyDependencies,
} from '@repo/features/configure-business-policy';
import { translateFieldErrors } from '@repo/shared/lib';
import { OperationError, QueryFeedback } from '@/widgets/operation-feedback';

export function BusinessPolicyPage({
  dependencies: d,
  feature,
  canCreate,
  canUpdate,
  canDelete,
  onNavigationState,
}: {
  dependencies: BusinessPolicyDependencies;
  feature: ReturnType<typeof createConfigureBusinessPolicyFeature>;
  canCreate: boolean;
  canUpdate: boolean;
  canDelete: boolean;
  onNavigationState?: NavigationReporter;
}) {
  useUiLanguage();
  const query = useQuery(
    configurationDetailQueryOptions(d.client, d.sessionScope, d.accommodationId, 'business-policies', 'task.sla'),
  );
  const [draft, setDraft] = useState<{ reminder: string; escalation: string } | null>(null);
  const [resetting, setResetting] = useState(false);
  const request = useMutation(query.data?.stored ? feature.updateMutationOptions : feature.createMutationOptions);
  const remove = useMutation(feature.deleteMutationOptions);
  useEffect(() => () => feature.reset(), [feature]);
  const value = { reminderMinutes: Number(draft?.reminder), escalationMinutes: Number(draft?.escalation) };
  const dirty = Boolean(
    draft &&
    (draft.reminder !== String(query.data?.value?.reminderMinutes) ||
      draft.escalation !== String(query.data?.value?.escalationMinutes)),
  );
  const busy = request.isPending || remove.isPending;
  useNavigationState(dirty || resetting, busy, onNavigationState);
  const slaFields = ['reminderMinutes', 'escalationMinutes'] as const;
  const form = useForm({
    errors:
      draft && !resetting
        ? translateFieldErrors(businessPolicyFieldErrors('task.sla', value, slaFields), translateMessage)
        : {},
    order: slaFields,
    busy,
  });
  const { reset } = form;
  function finish() {
    reset();
    setDraft(null);
    setResetting(false);
  }
  return (
    <Form
      form={form}
      onSubmit={() => {
        if (resetting) remove.mutate(undefined, { onSuccess: finish });
        else request.mutate({ value }, { onSuccess: finish });
      }}
    >
      <YStack gap={12} flexGrow={1}>
        <QueryFeedback
          pending={query.isPending}
          error={query.error}
          failed={translateUi('Chưa tải được chính sách vận hành.')}
          loaded={!!query.data}
          onRetry={() => void query.refetch()}
        />
        {query.data?.value && (
          <YStack gap={12}>
            <Text fontSize={14} lineHeight={24} fontWeight="700">
              {translateUi('ĐIỀU PHỐI')}
            </Text>
            {(['reminder', 'escalation'] as const).map((key) => {
              const stored = String(
                key === 'reminder' ? query.data!.value!.reminderMinutes : query.data!.value!.escalationMinutes,
              );
              const current = draft?.[key] ?? stored;
              const disabled = busy || resetting || !(query.data!.stored ? canUpdate : canCreate);
              const change = (next: string) =>
                setDraft((previous) => ({
                  reminder: String(query.data!.value!.reminderMinutes),
                  escalation: String(query.data!.value!.escalationMinutes),
                  ...previous,
                  [key]: next,
                }));
              return (
                <FieldGroup
                  key={key}
                  name={key === 'reminder' ? 'reminderMinutes' : 'escalationMinutes'}
                  label={
                    key === 'reminder' ? translateUi('Nhắc việc chưa nhận sau') : translateUi('Chuyển điều phối sau')
                  }
                >
                  <XStack gap={8} minHeight={36} alignItems="center" flexWrap="wrap">
                    <Label
                      width={139}
                      $compact={{ width: '100%' }}
                      fontSize={14}
                      lineHeight={18}
                      fontWeight="400"
                      htmlFor={`sla-${key}`}
                    >
                      {key === 'reminder'
                        ? translateUi('Nhắc việc chưa nhận sau')
                        : translateUi('Chuyển điều phối sau')}
                    </Label>
                    <XStack
                      flex={1}
                      minWidth={0}
                      borderWidth={1}
                      borderColor="$operationsBorderThemed"
                      borderRadius={8}
                      alignItems="center"
                      paddingHorizontal={4}
                    >
                      <Button
                        intent="ghost"
                        iconOnly
                        disabled={disabled || !/^\d+$/.test(current) || Number(current) <= 1}
                        aria-label={
                          key === 'reminder'
                            ? translateUi('Giảm thời gian nhắc')
                            : translateUi('Giảm thời gian chuyển điều phối')
                        }
                        onPress={() => change(String(Number(current) - 1))}
                      >
                        −
                      </Button>
                      <Input
                        id={`sla-${key}`}
                        aria-label={
                          key === 'reminder'
                            ? translateUi('Nhắc công việc sau (phút)')
                            : translateUi('Chuyển điều phối sau (phút)')
                        }
                        flex={1}
                        minWidth={0}
                        height={32}
                        borderWidth={0}
                        padding={0}
                        textAlign="center"
                        fontSize={14}
                        inputMode="numeric"
                        value={current}
                        disabled={disabled}
                        onChangeText={change}
                      />
                      <Button
                        intent="ghost"
                        iconOnly
                        disabled={disabled || !/^\d+$/.test(current) || Number(current) >= 2147483647}
                        aria-label={
                          key === 'reminder'
                            ? translateUi('Tăng thời gian nhắc')
                            : translateUi('Tăng thời gian chuyển điều phối')
                        }
                        onPress={() => change(String(Number(current) + 1))}
                      >
                        +
                      </Button>
                      <Text variant="body">{translateUi('phút')}</Text>
                    </XStack>
                  </XStack>
                </FieldGroup>
              );
            })}
            <Text fontSize={12} lineHeight={20} color="$operationsTextMutedThemed">
              {query.data.stored ? translateUi('Cấu hình khách sạn') : translateUi('Cấu hình mặc định')}
            </Text>
          </YStack>
        )}
        {!dirty && !resetting && query.data?.stored && canDelete && (
          <Button intent="outline" disabled={busy} onPress={() => setResetting(true)}>
            {translateUi('Khôi phục mặc định')}
          </Button>
        )}
        {(dirty || resetting) && (
          <YStack gap={12}>
            {resetting && <Text>{translateUi('Khôi phục thời gian xử lý mặc định?')}</Text>}
            <Form.Submit>{translateUi('Xác nhận lưu')}</Form.Submit>
            <Button
              intent="ghost"
              disabled={busy}
              onPress={() => {
                feature.reset();
                finish();
              }}
            >
              {translateUi('Hủy chỉnh sửa')}
            </Button>
          </YStack>
        )}
        <OperationError error={request.error ?? remove.error} />
      </YStack>
    </Form>
  );
}
