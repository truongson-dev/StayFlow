import { Stack, Text, type TaskStatusTone } from '@di/ui';

const colors = {
  pending: { surface: '$operationsPendingSurfaceThemed', text: '$operationsWarningTextThemed' },
  active: { surface: '$operationsInfoSurfaceThemed', text: '$operationsAccentThemed' },
  success: { surface: '$operationsSuccessSurfaceThemed', text: '$operationsOnlineTextThemed' },
  neutral: { surface: '$operationsInactiveSurfaceThemed', text: '$operationsTextMutedThemed' },
} as const satisfies Record<TaskStatusTone, { surface: string; text: string }>;

/** Mobile status badges keep their geometry and colors, with a native bold face. */
export function MobileTaskStatusChip({ status, tone = 'pending' }: { status: string; tone?: TaskStatusTone }) {
  const appearance = colors[tone];
  return (
    <Stack
      alignSelf="flex-start"
      flexShrink={0}
      minHeight={24}
      borderRadius={8}
      paddingHorizontal={8}
      paddingVertical={4}
      backgroundColor={appearance.surface}
    >
      <Text flexShrink={1} fontSize={11} lineHeight={16} fontWeight="bold" color={appearance.text}>
        {status}
      </Text>
    </Stack>
  );
}
