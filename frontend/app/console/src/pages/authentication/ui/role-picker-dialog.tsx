import { useMemo } from 'react';
import {
  Briefcase,
  Building2,
  Button,
  ChoiceTile,
  ChoiceTileGroup,
  IdCard,
  ShieldCheck,
  Text,
  XStack,
  YStack,
} from '@di/ui';
import { ContentDialog } from '@di/ui/option-dialog.web';
import { staffRoleLabel } from '@repo/entities/access';
import type { ConsoleAccountType, ConsoleRole } from '@repo/features/sign-in';
import { useConsoleText } from '@/shared/i18n';

const tiles = {
  OWNER: { title: 'Chủ khách sạn', icon: Building2 },
  AGENCY: { title: 'Đại lý', icon: Briefcase },
  STAFF: { title: 'Nhân viên', icon: IdCard },
} as const satisfies Record<ConsoleAccountType, { title: string; icon: typeof Building2 }>;

/** The id of the first tile; the dialog opens with focus on it so the keyboard can choose at once. */
export const firstRoleTileId = 'console-role-0';

/**
 * The roles one email can enter in this app, one tile each. The server already kept only the roles that can sign in
 * now, so every tile is a real choice; pressing one sends the code for that role.
 */
export function RolePickerDialog({
  roles,
  busy,
  onChoose,
  onClose,
  onOtherEmail,
}: {
  roles: readonly ConsoleRole[];
  busy: boolean;
  onChoose: (type: ConsoleAccountType) => void;
  onClose: () => void;
  onOtherEmail: () => void;
}) {
  const { t, message } = useConsoleText();
  const descriptions = useMemo(() => {
    const staffRole = (code: string) => {
      const label = staffRoleLabel(code);
      return label ? message(label) : code;
    };
    return roles.map((role) => {
      switch (role.type) {
        case 'OWNER':
          if (!role.hotelName) return '';
          return role.otherHotelCount > 0
            ? t('{0} · và {1} khách sạn khác', role.hotelName, role.otherHotelCount)
            : role.hotelName;
        case 'AGENCY':
          return role.agencyName ?? '';
        case 'STAFF':
          return [role.staffRoleCodes.map(staffRole).join(', '), role.hotelName].filter(Boolean).join(' · ');
      }
    });
  }, [roles, t, message]);
  return (
    <ContentDialog
      title={t('Chọn vai trò để vào')}
      closeLabel={t('Đóng')}
      closePlacement="header"
      initialFocusId={firstRoleTileId}
      closeDisabled={busy}
      placement="sheet"
      maxWidth={520}
      onClose={onClose}
      footer={
        <YStack gap={12} alignItems="center">
          <XStack gap={8} alignItems="center">
            <ShieldCheck size={14} color="$muted" />
            <Text muted fontSize={12} lineHeight={16}>
              {t('Mã OTP sẽ gửi tới email sau khi chọn.')}
            </Text>
          </XStack>
          <YStack alignSelf="stretch" borderTopWidth={1} borderColor="$borderColor" paddingTop={12} alignItems="center">
            <Button type="button" intent="link" disabled={busy} onPress={onOtherEmail}>
              <Text fontWeight="600" color="$actionTextThemed">
                {t('Dùng email khác')}
              </Text>
            </Button>
          </YStack>
        </YStack>
      }
    >
      <YStack gap={16} paddingVertical={4}>
        <Text muted fontSize={14} lineHeight={20}>
          {t('Email này có nhiều vai trò. Chọn vai trò bạn muốn dùng lần này.')}
        </Text>
        <ChoiceTileGroup label={t('Chọn vai trò để vào')}>
          {roles.map((role, index) => {
            const { title, icon } = tiles[role.type];
            return (
              <ChoiceTile
                key={role.type}
                id={`console-role-${index}`}
                icon={icon}
                title={t(title)}
                description={descriptions[index] || undefined}
                disabled={busy}
                onPress={() => onChoose(role.type)}
              />
            );
          })}
        </ChoiceTileGroup>
      </YStack>
    </ContentDialog>
  );
}
