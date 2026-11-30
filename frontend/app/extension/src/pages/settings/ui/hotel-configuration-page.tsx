import { formatStayTime, translateUi, useUiLanguage } from '@/shared/lib';
import { useQueries, useQuery } from '@tanstack/react-query';
import { Button, Text, XStack, YStack, SlidersHorizontal, Settings, ChevronRight } from '@di/ui';
import { configurationDetailQueryOptions } from '@repo/entities/configuration';
import { accommodationQueryOptions, accommodationTimeZone } from '@repo/entities/property';
import type { BusinessPolicyDependencies } from '@repo/features/configure-business-policy';
import { QueryFeedback } from '@/widgets/operation-feedback';

export function HotelConfigurationPage({
  dependencies: d,
  hotelName,
  canReadBusiness,
  canReadSystem,
  onBusiness,
  onSystem,
}: {
  dependencies: BusinessPolicyDependencies;
  hotelName: string;
  canReadBusiness: boolean;
  canReadSystem: boolean;
  onBusiness: () => void;
  onSystem: () => void;
}) {
  useUiLanguage();
  // The hotel clock: the shell reads the accommodation when the role may; this only observes that cached read.
  const timeZone = accommodationTimeZone(
    useQuery({ ...accommodationQueryOptions(d.client, d.sessionScope, d.accommodationId), enabled: false }).data,
  );
  const entries = useQueries({
    queries: [
      {
        ...configurationDetailQueryOptions(
          d.client,
          d.sessionScope,
          d.accommodationId,
          'business-policies',
          'task.sla',
        ),
        enabled: canReadBusiness,
      },
      {
        ...configurationDetailQueryOptions(
          d.client,
          d.sessionScope,
          d.accommodationId,
          'system-flags',
          'task.sla.reminder_enabled',
        ),
        enabled: canReadSystem,
      },
    ],
  });
  const rows = [
    {
      visible: canReadBusiness,
      title: translateUi('Cấu hình nghiệp vụ'),
      label: translateUi('Nghiệp vụ'),
      description: translateUi('Thời gian nhắc công việc\nChuyển điều phối'),
      icon: SlidersHorizontal,
      onOpen: onBusiness,
      query: entries[0],
    },
    {
      visible: canReadSystem,
      title: translateUi('Cấu hình hệ thống'),
      label: translateUi('Hệ thống'),
      // LOW: name what the page holds, not how it is stored.
      description: translateUi('Kết thúc phiên khi hết ca\nNhắc công việc tự động'),
      icon: Settings,
      onOpen: onSystem,
      query: entries[1],
    },
  ].filter((row) => row.visible);
  const latest = rows
    .filter((row) => row.query.data?.updatedAt)
    .sort((a, b) => Date.parse(b.query.data!.updatedAt!) - Date.parse(a.query.data!.updatedAt!))[0];
  return (
    <YStack gap={12} flexGrow={1}>
      <Text marginBottom={4} fontSize={14} lineHeight={24} color="$operationsTextMutedThemed">
        {translateUi('Thiết lập cách khách sạn vận hành')}
      </Text>
      {rows.map((row) => (
        <Button
          key={translateUi(row.label)}
          intent="outline"
          minHeight={84}
          height="auto"
          borderRadius={12}
          borderColor="$operationsBorderThemed"
          paddingHorizontal={12}
          paddingVertical={12}
          onPress={row.onOpen}
          aria-label={row.title}
        >
          <XStack width="100%" gap={10} alignItems="center">
            <YStack
              width={36}
              height={36}
              flexShrink={0}
              borderRadius={8}
              backgroundColor="$operationsInfoSurfaceThemed"
              alignItems="center"
              justifyContent="center"
            >
              <row.icon size={20} color="$actionTextThemed" />
            </YStack>
            <YStack flex={1} minWidth={0} gap={2}>
              <Text variant="subtitle" fontWeight="700" textAlign="left">
                {row.title}
              </Text>
              <Text variant="body" color="$operationsTextMutedThemed" textAlign="left">
                {translateUi(row.description)}
              </Text>
            </YStack>
            <ChevronRight size={18} color="$operationsTextMutedThemed" />
          </XStack>
        </Button>
      ))}
      <YStack
        gap={12}
        padding={14}
        borderWidth={1}
        borderColor="$operationsBorderThemed"
        borderRadius={12}
        backgroundColor="$surfaceWhiteThemed"
      >
        <Text fontSize={16} lineHeight={24} fontWeight="700">
          {translateUi('Trạng thái cấu hình')}
        </Text>
        {rows.map((row) => (
          <YStack key={translateUi(row.label)}>
            <QueryFeedback
              pending={row.query.isPending}
              error={row.query.error}
              loaded={!!row.query.data}
              onRetry={() => void row.query.refetch()}
            />
            {row.query.data && (
              <XStack minHeight={30} gap={12} alignItems="center">
                <row.icon size={20} color="$actionTextThemed" />
                <Text width={114} fontSize={14} lineHeight={22}>
                  {translateUi(row.label)}
                </Text>
                <XStack flex={1} minWidth={0} gap={6} alignItems="center">
                  <YStack
                    width={8}
                    height={8}
                    borderRadius={4}
                    flexShrink={0}
                    backgroundColor={
                      (row.query.data.enabled ?? row.query.data.stored)
                        ? '$operationsOnlineTextThemed'
                        : '$operationsActionThemed'
                    }
                  />
                  <Text flex={1} minWidth={0} fontSize={14} lineHeight={22}>
                    {row.query.data.enabled === null
                      ? row.query.data.stored
                        ? translateUi('Đã tùy chỉnh')
                        : translateUi('Đang dùng mặc định')
                      : row.query.data.enabled
                        ? translateUi('Đang bật')
                        : translateUi('Đang tắt')}
                  </Text>
                </XStack>
              </XStack>
            )}
          </YStack>
        ))}
      </YStack>
      <Text fontSize={14} lineHeight={22} color="$operationsTextMutedThemed">
        {translateUi('ⓘ Thay đổi áp dụng cho {0}.', hotelName)}
      </Text>
      {latest && (
        <YStack
          gap={8}
          padding={14}
          borderWidth={1}
          borderColor="$operationsBorderThemed"
          borderRadius={12}
          backgroundColor="$surfaceWhiteThemed"
        >
          <Text fontSize={16} lineHeight={24} fontWeight="700">
            {translateUi('Cập nhật gần nhất')}
          </Text>
          <XStack gap={12}>
            <Text flex={1} fontSize={14} lineHeight={22}>
              {translateUi('Đã cập nhật')}
            </Text>
            <Text flex={1} fontSize={14} lineHeight={22}>
              {formatStayTime(latest.query.data!.updatedAt!, timeZone)}
            </Text>
          </XStack>
          <Text fontSize={14} lineHeight={22} color="$operationsTextMutedThemed">
            {latest.title}
          </Text>
        </YStack>
      )}
    </YStack>
  );
}
