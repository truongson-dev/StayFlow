import type { ReactNode } from 'react';
import { Stack, StaffRoleAvatar, Text, XStack, type StaffRoleIllustration } from '../../../shared/mobile-ui';
import type { Identity } from '@repo/entities/session';
import { useMobileIconFrame, useMobileText } from '../../../shared/lib';

/** The greeting character follows the role label's precedence. */
function roleIllustration(identity: Identity): StaffRoleIllustration {
  if (identity.roleCodes.includes('manager')) return 'manager';
  if (identity.roleCodes.includes('receptionist')) return 'receptionist';
  if (identity.roleCodes.includes('housekeeper')) return 'housekeeper';
  if (identity.roleCodes.includes('accountant')) return 'accountant';
  if (identity.roleCodes.includes('storekeeper')) return 'storekeeper';
  return identity.type === 'OWNER' ? 'owner' : 'staff';
}

/** Role character, name and role label greeting the signed-in person, with an optional trailing block. */
export function StaffGreeting({
  identity,
  trailing,
  prominent = false,
  onPrimary = false,
}: {
  identity: Identity;
  trailing?: ReactNode;
  prominent?: boolean;
  onPrimary?: boolean;
}) {
  const { t } = useMobileText();
  const { darkFrame } = useMobileIconFrame();
  // `/me` carries the caller's own name, so human accounts are greeted without reading another directory.
  const name = identity.name ?? undefined;
  const receptionist = identity.roleCodes.includes('receptionist');
  return (
    <XStack gap={prominent ? 10 : 12} alignItems="center" minHeight={prominent ? 44 : 52}>
      <Stack
        width={48}
        height={48}
        borderRadius={24}
        backgroundColor="$surfaceWhiteThemed"
        alignItems="center"
        justifyContent="center"
        flexShrink={0}
        $theme-dark={darkFrame}
      >
        <StaffRoleAvatar role={roleIllustration(identity)} size={44} />
      </Stack>
      <Stack flex={1} minWidth={0} gap={prominent ? 2 : 3}>
        <Text
          numberOfLines={1}
          ellipsizeMode="tail"
          fontSize={prominent ? 18 : 16}
          lineHeight={prominent ? 24 : 22}
          fontWeight={prominent ? '700' : '600'}
          color={onPrimary ? '$surfaceWhite' : '$mobileTextPrimary'}
        >
          {name !== undefined ? t('Chào {0}', name) : t('Chào bạn')}
        </Text>
        <Text
          fontSize={13}
          lineHeight={18}
          fontWeight="400"
          color={onPrimary ? '$surfaceWhite' : '$mobileTextSecondary'}
          opacity={onPrimary ? 0.85 : 1}
        >
          {identity.roleCodes.includes('manager')
            ? t('Quản lý')
            : receptionist
              ? t('Lễ tân')
              : identity.roleCodes.includes('housekeeper')
                ? t('Buồng phòng')
                : identity.roleCodes.includes('accountant')
                  ? t('Kế toán')
                  : identity.roleCodes.includes('storekeeper')
                    ? t('Thủ kho')
                    : identity.type === 'OWNER'
                      ? t('Chủ cơ sở')
                      : t('Nhân viên')}
        </Text>
      </Stack>
      {trailing && <Stack flexShrink={0}>{trailing}</Stack>}
    </XStack>
  );
}
