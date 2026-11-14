import { translateUi, useUiLanguage } from '@/shared/lib';
import { useNavigationState, type NavigationReporter } from '@/shared/lib';
import { useEffect } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Button, Text, XStack, YStack, ShieldCheck } from '@di/ui';
import { configurationDetailQueryOptions } from '@repo/entities/configuration';
import {
  type createConfigureSystemFlagFeature,
  type SystemFlagDependencies,
} from '@repo/features/configure-system-flag';
import { OperationError, QueryFeedback } from '@/widgets/operation-feedback';

export function SystemSettingsPage({
  dependencies: d,
  feature,
  hotelName,
  canCreate,
  canUpdate,
  canDelete,
  onNavigationState,
}: {
  dependencies: SystemFlagDependencies;
  feature: ReturnType<typeof createConfigureSystemFlagFeature>;
  hotelName: string;
  canCreate: boolean;
  canUpdate: boolean;
  canDelete: boolean;
  onNavigationState?: NavigationReporter;
}) {
  useUiLanguage();
  const query = useQuery(
    configurationDetailQueryOptions(
      d.client,
      d.sessionScope,
      d.accommodationId,
      'system-flags',
      'task.sla.reminder_enabled',
    ),
  );
  const request = useMutation(query.data?.stored ? feature.updateMutationOptions : feature.createMutationOptions);
  const remove = useMutation(feature.deleteMutationOptions);
  useEffect(() => () => feature.reset(), [feature]);
  const busy = request.isPending || remove.isPending;
  useNavigationState(false, busy, onNavigationState);
  return (
    <YStack gap={12} flexGrow={1}>
      <QueryFeedback
        pending={query.isPending}
        error={query.error}
        loaded={!!query.data}
        onRetry={() => void query.refetch()}
      />
      <YStack gap={12}>
        <Text fontSize={14} lineHeight={24} fontWeight="700">
          {translateUi('PHIÊN LÀM VIỆC & CA')}
        </Text>
        <XStack
          minHeight={64}
          backgroundColor="$operationsSurfaceSubtleThemed"
          borderRadius={8}
          paddingHorizontal={8}
          gap={12}
          alignItems="center"
        >
          <ShieldCheck size={24} color="$primary" />
          <YStack flex={1} minWidth={0} gap={4}>
            <Text fontSize={14} lineHeight={24}>
              {translateUi('Kết thúc phiên khi hết ca')}
            </Text>
            <Text variant="caption" color="$operationsTextMutedThemed">
              {translateUi('Áp dụng bắt buộc cho phiên theo ca.')}
            </Text>
          </YStack>
        </XStack>
        <Text variant="body" color="$operationsTextMutedThemed">
          {translateUi('Thiết lập áp dụng cho nhân viên trong khách sạn.')}
        </Text>
      </YStack>
      {query.data && (
        <YStack gap={12}>
          <Text fontSize={14} lineHeight={24} fontWeight="700">
            {translateUi('ĐIỀU PHỐI')}
          </Text>
          <XStack gap={12} minHeight={48} alignItems="center">
            <YStack flex={1} minWidth={0} gap={4}>
              <Text variant="body">{translateUi('Nhắc công việc tự động')}</Text>
              <Text variant="caption" color="$operationsTextMutedThemed">
                {query.data.stored ? translateUi('Cấu hình khách sạn') : translateUi('Cấu hình mặc định')}
              </Text>
            </YStack>
            <Button
              role="switch"
              aria-checked={Boolean(query.data.enabled)}
              aria-label={translateUi('Nhắc công việc tự động')}
              width={36}
              minWidth={36}
              height={20}
              padding={2}
              borderRadius={10}
              backgroundColor={query.data.enabled ? '$operationsAction' : '$operationsBorderThemed'}
              disabled={busy || !(query.data.stored ? canUpdate : canCreate)}
              onPress={() => {
                remove.reset();
                request.mutate({ enabled: !query.data!.enabled });
              }}
            >
              <XStack width="100%" justifyContent={query.data.enabled ? 'flex-end' : 'flex-start'}>
                <YStack width={16} height={16} borderRadius={8} backgroundColor="$surfaceWhiteThemed" />
              </XStack>
            </Button>
          </XStack>
          <Text variant="caption" color="$operationsTextMutedThemed">
            {query.data.enabled ? translateUi('Đang bật') : translateUi('Đang tắt')}
          </Text>
        </YStack>
      )}
      <OperationError error={request.error ?? remove.error} />
      {query.data?.stored && canDelete && (
        <Button
          intent="outline"
          disabled={busy}
          onPress={() => {
            request.reset();
            remove.mutate();
          }}
        >
          {translateUi('Khôi phục mặc định')}
        </Button>
      )}
      <Text fontSize={14} lineHeight={22} color="$operationsTextMutedThemed">
        {translateUi('ⓘ Thiết lập áp dụng cho {0}.', hotelName)}
      </Text>
    </YStack>
  );
}
