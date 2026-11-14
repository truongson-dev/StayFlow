import type { ReactNode } from 'react';
import { Card, Stack, Text } from '@di/ui';
import { mobileDarkCardFrame, useMobileIconFrame } from '../../../shared/lib';

/** The mobile list empty state; callers provide translated context and a matching icon. */
export function MobileEmptyCard({
  title,
  hint,
  icon,
  appearance = 'default',
}: {
  title: string;
  hint: string;
  icon: ReactNode;
  appearance?: 'default' | 'subtle';
}) {
  const subtle = appearance === 'subtle';
  const { darkFrame } = useMobileIconFrame(subtle ? 'actionWarningTextThemed' : 'actionTextThemed');
  return (
    <Card
      role="status"
      alignSelf="stretch"
      minHeight={subtle ? 180 : 168}
      paddingHorizontal={20}
      paddingVertical={subtle ? 20 : 24}
      gap={12}
      alignItems="center"
      justifyContent="center"
      borderRadius={20}
      borderWidth={1}
      borderColor="$operationsBorderThemed"
      backgroundColor={subtle ? '$operationsSurfaceSubtleThemed' : '$surfaceWhiteThemed'}
      shadowOpacity={0}
      elevation={0}
      $theme-dark={mobileDarkCardFrame}
    >
      <Stack
        width={subtle ? 48 : 44}
        height={subtle ? 48 : 44}
        borderRadius="$circle"
        borderWidth={subtle ? 1 : 0}
        borderColor={subtle ? '$operationsWarningSurfaceThemed' : undefined}
        backgroundColor={subtle ? '$operationsWarningSurfaceThemed' : '$mobileIconSurface'}
        alignItems="center"
        justifyContent="center"
        aria-hidden
        $theme-dark={darkFrame}
      >
        {icon}
      </Stack>
      <Stack
        gap={subtle ? 6 : 4}
        width={subtle ? undefined : '100%'}
        maxWidth={subtle ? undefined : 300}
        alignItems="center"
      >
        <Text fontSize={14} lineHeight={20} fontWeight="bold" textAlign="center" color="$mobileTextPrimary">
          {title}
        </Text>
        <Text fontSize={subtle ? 14 : 12} lineHeight={subtle ? 20 : 18} textAlign="center" color="$mobileTextSecondary">
          {hint}
        </Text>
      </Stack>
    </Card>
  );
}
