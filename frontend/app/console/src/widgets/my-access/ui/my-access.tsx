import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Button,
  Check,
  CheckCircle,
  Disclosure,
  LoadFailedState,
  Text,
  ToastNotice,
  XStack,
  YStack,
  useUiText,
} from '@di/ui';
import type { HttpClient } from '@repo/shared/api';
import { myAccessQueryOptions } from '@repo/entities/access';
import { useConsoleText } from '@/shared/i18n';
import { accessGroups, previewOf, type AccessGroup } from '../model/access-groups';
import styles from './my-access.module.css';

function GroupActions({ group }: { group: AccessGroup }) {
  const { t } = useConsoleText();
  const [showAll, setShowAll] = useState(false);
  const { shown, hidden, foldable } = previewOf(group, showAll);
  return (
    <YStack gap={4}>
      <YStack role="list" aria-label={group.title}>
        {shown.map((action) => (
          <XStack key={action.code} role="listitem" gap={10} minHeight={32} alignItems="center">
            <Check size={16} color="$primary" />
            <Text flex={1} minWidth={0} fontSize={14}>
              {action.label}
            </Text>
          </XStack>
        ))}
      </YStack>
      {foldable && (
        <Button intent="link" alignSelf="flex-start" onPress={() => setShowAll(!showAll)}>
          {showAll ? t('Thu gọn') : t('Xem thêm {0} quyền', hidden)}
        </Button>
      )}
    </YStack>
  );
}

/**
 * What the signed-in account may do in its hotel, read from the same "my access" route the mobile and extension
 * apps use: the Owner holds the whole catalog their plan covers, a Staff what was granted to them.
 */
export function MyAccess({
  client,
  sessionScope,
  accommodationId,
  owner,
}: {
  client: HttpClient;
  sessionScope: string;
  accommodationId: string;
  /** The account is the hotel Owner, whose rights are the plan's rather than a list of grants. */
  owner: boolean;
}) {
  const { t } = useConsoleText();
  const uiText = useUiText();
  const access = useQuery(myAccessQueryOptions(client, sessionScope, accommodationId));
  const groups = useMemo(
    () => accessGroups(access.data?.permissionCodes ?? [], uiText),
    [access.data?.permissionCodes, uiText],
  );
  return (
    <YStack gap={16} minWidth={0} className={styles.root}>
      <Text muted fontSize={14}>
        {owner
          ? t('Chủ khách sạn có toàn quyền trong phạm vi gói đang dùng.')
          : t('Các quyền đang được cấp cho tài khoản của bạn.')}
      </Text>
      {access.isPending && <Text muted>{t('Đang tải quyền…')}</Text>}
      {access.isError && (
        <>
          <ToastNotice eventKey={access.error} action={{ label: t('Thử lại'), onPress: () => void access.refetch() }}>
            {t('Không tải được quyền hạn.')}
          </ToastNotice>
          {!access.data && (
            <LoadFailedState message={t('Chưa tải được quyền tài khoản.')} onRetry={() => void access.refetch()} />
          )}
        </>
      )}
      {access.isSuccess && !groups.length && <Text muted>{t('Chưa có quyền nào.')}</Text>}
      <div className={styles.groups}>
        {groups.map((group, index) => (
          <Disclosure
            key={group.title}
            plain
            defaultOpen={index === 0}
            leading={<CheckCircle size={18} color="$primary" />}
            title={`${group.title} (${group.actions.length})`}
          >
            <GroupActions group={group} />
          </Disclosure>
        ))}
      </div>
    </YStack>
  );
}
