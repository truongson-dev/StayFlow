import { Badge, LockKeyhole, Text, XStack, YStack } from '@di/ui';
import type { AccommodationOwner } from '@repo/entities/property';
import { useConsoleText } from '@/shared/i18n';

/** The hotel Owner's name and email, with "Bạn" when the one looking at the directory is that Owner. */
export function OwnerIdentityCell({ owner, viewerIsOwner }: { owner: AccommodationOwner; viewerIsOwner: boolean }) {
  const { t } = useConsoleText();
  return (
    <YStack gap={2} minWidth={0}>
      <XStack gap={8} alignItems="center" minWidth={0}>
        <Text fontWeight="600" fontSize={14} numberOfLines={1} flexShrink={1}>
          {owner.name}
        </Text>
        {viewerIsOwner && (
          <Badge size="$1" flexShrink={0}>
            {t('Bạn')}
          </Badge>
        )}
      </XStack>
      <Text muted fontSize={12} numberOfLines={1}>
        {owner.email}
      </Text>
    </YStack>
  );
}

/** The Owner holds every right the hotel's plan gives, so the role needs no grant lookup. */
export function OwnerRoleCell() {
  const { t } = useConsoleText();
  return (
    <YStack gap={4} minWidth={0}>
      <Badge size="$2" backgroundColor="$subtle" color="$primary">
        {t('Chủ khách sạn')}
      </Badge>
      <Text muted fontSize={12}>
        {t('Toàn quyền')}
      </Text>
    </YStack>
  );
}

/** The Owner account is neither edited nor disabled from the directory, so its action column only says so. */
export function OwnerActionCell() {
  const { t } = useConsoleText();
  return (
    <XStack gap={6} alignItems="center" justifyContent="flex-end">
      <LockKeyhole size={14} color="$muted" />
      <Text muted fontSize={12}>
        {t('Tài khoản chủ')}
      </Text>
    </XStack>
  );
}
