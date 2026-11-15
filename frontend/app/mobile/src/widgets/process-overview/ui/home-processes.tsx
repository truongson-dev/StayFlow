import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ToastNotice,
  Button,
  Card,
  LayoutDashboard,
  LoadFailedState,
  LoadingSkeleton,
  Stack,
  Text,
  XStack,
} from '@di/ui';
import type { HttpClient } from '@repo/shared/api';
import {
  processOverview,
  processOverviewHeadline,
  processSummariesQueryOptions,
  type ProcessSummary,
} from '@repo/entities/process-map';
import { mobileDarkCardFrame, useMobileText } from '../../../shared/lib';
import { summaryColors } from '../lib/process-status';
import { ProcessSummaryRow } from './process-summary-row';

type Dependencies = { client: HttpClient; sessionScope: string; accommodationId: string };

/** Hotel-wide process health on Home: one verdict, the share of each group, then the processes that need a look. */
export function HomeProcesses({
  dependencies,
  foreground,
  onOpen,
  onAll,
}: {
  dependencies: Dependencies;
  foreground: boolean;
  onOpen: (process: ProcessSummary) => void;
  onAll: () => void;
}) {
  const { client, sessionScope, accommodationId } = dependencies;
  const { t, message } = useMobileText();
  const query = useQuery({
    ...processSummariesQueryOptions(client, sessionScope, accommodationId),
    refetchInterval: foreground ? 30000 : false,
    refetchIntervalInBackground: false,
  });
  const overview = useMemo(() => processOverview(query.data?.items ?? []), [query.data]);
  const [surface, tone] = summaryColors(overview.worst);
  const shares = [
    { id: 'attention', count: overview.attention, color: tone, label: t('{0} cần chú ý', overview.attention) },
    {
      id: 'healthy',
      count: overview.healthy,
      color: '$mobileSuccessAccent',
      label: t('{0} ổn định', overview.healthy),
    },
    {
      id: 'unscored',
      count: overview.unscored,
      color: '$mobileBorderMuted',
      label: t('{0} chưa có kết quả', overview.unscored),
    },
  ].filter((share) => share.count > 0);
  return (
    <Stack gap={10}>
      <XStack gap={10} alignItems="center">
        <Text flex={1} fontSize={15} lineHeight={20} fontWeight="bold" color="$mobileTextPrimary">
          {t('Quy trình vận hành')}
        </Text>
        <Button intent="ghost" aria-label={t('Xem tất cả quy trình')} onPress={onAll}>
          {t('Xem tất cả')}
        </Button>
      </XStack>
      {query.isPending && <LoadingSkeleton rows={2} />}
      {query.isError && (
        <ToastNotice
          eventKey={query.error}
          action={{
            label: t('Tải lại quy trình vận hành'),
            onPress: () => {
              void query.refetch();
            },
          }}
        >
          {t('Tải lại quy trình vận hành')}
        </ToastNotice>
      )}
      {query.isError && !query.data && (
        <LoadFailedState message={t('Chưa tải được quy trình vận hành.')} onRetry={() => void query.refetch()} />
      )}
      {query.isSuccess && overview.total === 0 && (
        <Text color="$muted" fontSize={14}>
          {t('Khách sạn này chưa có quy trình nào đang hoạt động.')}
        </Text>
      )}
      {query.isSuccess && overview.total > 0 && (
        <Card
          padding={0}
          borderRadius={16}
          borderWidth={1}
          borderColor="$operationsBorderThemed"
          backgroundColor="$surfaceWhiteThemed"
          shadowColor="$shadowColor"
          shadowOpacity={0.7}
          shadowOffset={{ width: 0, height: 3 }}
          shadowRadius={8}
          elevation={3}
          overflow="visible"
          $theme-dark={mobileDarkCardFrame}
        >
          <Stack borderRadius={15} overflow="hidden">
            <Stack padding={12} gap={10}>
              <XStack gap={10} alignItems="center">
                <Stack
                  width={38}
                  height={38}
                  borderRadius={8}
                  backgroundColor={surface}
                  alignItems="center"
                  justifyContent="center"
                >
                  <LayoutDashboard size={20} color={tone} />
                </Stack>
                <Stack flex={1} minWidth={0} gap={2}>
                  <Text
                    fontSize={14}
                    lineHeight={18}
                    fontWeight="600"
                    color={overview.attention > 0 ? tone : '$mobileTextPrimary'}
                    accessibilityLiveRegion="polite"
                  >
                    {message(processOverviewHeadline(overview))}
                  </Text>
                  <Text fontSize={12} lineHeight={18} color="$mobileTextSecondary">
                    {[
                      t('{0} quy trình', overview.total),
                      overview.activeCount === null ? null : t('{0} lượt đang xử lý', overview.activeCount),
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </Text>
                </Stack>
              </XStack>
              <XStack
                height={8}
                gap={2}
                borderRadius={8}
                overflow="hidden"
                accessibilityRole="image"
                accessibilityLabel={shares.map((share) => share.label).join(', ')}
              >
                {shares.map((share) => (
                  <Stack key={share.id} flex={share.count} backgroundColor={share.color} />
                ))}
              </XStack>
              <XStack gap={12} flexWrap="wrap">
                {shares.map((share) => (
                  <XStack key={share.id} gap={6} alignItems="center">
                    <Stack width={6} height={6} borderRadius={3} backgroundColor={share.color} />
                    <Text fontSize={12} lineHeight={16} color="$mobileTextSecondary">
                      {share.label}
                    </Text>
                  </XStack>
                ))}
              </XStack>
            </Stack>
            {overview.leading.map((process) => (
              <Stack key={process.processId} borderTopWidth={1} borderColor="$mobileDivider">
                <ProcessSummaryRow process={process} onOpen={() => onOpen(process)} />
              </Stack>
            ))}
          </Stack>
        </Card>
      )}
    </Stack>
  );
}
