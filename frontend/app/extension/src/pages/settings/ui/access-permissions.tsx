import { useQuery } from '@tanstack/react-query';
import { InfoCallout, Text, YStack, useUiText } from '@di/ui';
import { myAccessQueryOptions, permissionSummary } from '@repo/entities/access';
import type { BusinessPolicyDependencies } from '@repo/features/configure-business-policy';
import { getUiDateLocale, translateUi } from '@/shared/lib';
import { QueryFeedback } from '@/widgets/operation-feedback';

/** What the signed-in staff member may do, told as plain sentences by work, from the grants the server holds now. */
export function AccessPermissions({ dependencies: d }: { dependencies: BusinessPolicyDependencies }) {
  const uiText = useUiText();
  const query = useQuery(myAccessQueryOptions(d.client, d.sessionScope, d.accommodationId));
  const groups = permissionSummary(query.data?.permissionCodes ?? [], {
    translate: uiText,
    locale: getUiDateLocale(),
  });
  return (
    <YStack gap={12}>
      <Text variant="body" color="$muted">
        {translateUi('Các quyền bạn đang có.')}
      </Text>
      <QueryFeedback
        pending={query.isPending}
        error={query.error}
        failed={translateUi('Chưa tải được quyền truy cập.')}
        empty={query.isSuccess && groups.length === 0}
        loaded={!!query.data}
        onRetry={() => void query.refetch()}
      />
      <YStack role="list" aria-label={translateUi('Bạn được phép')}>
        {groups.map((group, index) => (
          <YStack
            key={group.title}
            role="listitem"
            gap={6}
            paddingVertical={14}
            borderTopWidth={index ? 1 : 0}
            borderColor="$operationsBorderThemed"
          >
            <Text variant="subtitle" fontWeight="700">
              {group.title}
            </Text>
            {group.sentences.map((sentence) => (
              <Text key={sentence} variant="body" style={{ overflowWrap: 'anywhere' }}>
                {sentence}
              </Text>
            ))}
          </YStack>
        ))}
      </YStack>
      {query.isSuccess && (
        <InfoCallout title={translateUi('Cần thêm quyền?')}>{translateUi('Hãy nhờ Quản lý kiểm tra.')}</InfoCallout>
      )}
    </YStack>
  );
}
