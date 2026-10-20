import { useContext, type ReactNode } from 'react';
import { XStack, YStack, isWeb } from 'tamagui';
import { InteractionRow } from './interaction-row';
import { Text } from './typography';
import { Check } from '../icons';
import { useUiText } from '../i18n/use-ui-text';
import { DesktopAppearanceContext } from '../presentation-context';

/** How a task status reads at a glance: waiting, being handled, done or withdrawn — one colour each. */
export type TaskStatusTone = 'pending' | 'active' | 'success' | 'neutral';

const toneColors = {
  pending: { surface: '$operationsPendingSurfaceThemed', text: '$operationsWarningTextThemed' },
  active: { surface: '$operationsInfoSurfaceThemed', text: '$operationsAccentThemed' },
  success: { surface: '$operationsSuccessSurfaceThemed', text: '$operationsOnlineTextThemed' },
  neutral: { surface: '$operationsInactiveSurfaceThemed', text: '$operationsTextMutedThemed' },
} as const satisfies Record<TaskStatusTone, { surface: string; text: string }>;

/** The status chip of a task card or detail, so both show one state in one colour. */
export function TaskStatusChip({ status, tone = 'pending' }: { status: string; tone?: TaskStatusTone }) {
  const colors = toneColors[tone];
  return (
    <YStack
      alignSelf="flex-start"
      flexShrink={0}
      minHeight={24}
      borderRadius={8}
      paddingHorizontal={8}
      paddingVertical={4}
      backgroundColor={colors.surface}
    >
      <Text flexShrink={1} fontSize={11} lineHeight={16} fontWeight="600" color={colors.text}>
        {status}
      </Text>
    </YStack>
  );
}

/** Task-free presentation: callers supply status, progress and authorized actions. */
export function TaskPreview({
  title,
  metadata,
  icon,
  status,
  tone = 'pending',
  steps,
  openLabel,
  onOpen,
  actions,
  footer,
}: {
  title: string;
  metadata?: ReactNode;
  icon?: ReactNode;
  status: string;
  tone?: TaskStatusTone;
  steps?: readonly { label: string; reached: boolean }[];
  openLabel: string;
  onOpen?: () => void;
  actions?: ReactNode;
  footer?: ReactNode;
}) {
  const t = useUiText();
  const comfortable = useContext(DesktopAppearanceContext) === 'comfortable';
  const OpenSurface = onOpen ? InteractionRow : YStack;
  return (
    <YStack
      width="100%"
      backgroundColor="$background"
      borderWidth={1}
      borderRadius={comfortable ? 12 : 10}
      borderColor="$operationsBorderThemed"
      padding={comfortable ? 8 : 4}
      gap={4}
    >
      <XStack gap={4} alignItems="flex-start">
        <OpenSurface
          flex={1}
          minWidth={0}
          minHeight={64}
          paddingHorizontal={isWeb ? 12 : 8}
          paddingVertical={10}
          borderRadius={8}
          aria-label={openLabel}
          onPress={onOpen}
        >
          <YStack width="100%" gap={comfortable ? 16 : 6}>
            <XStack gap={10} alignItems="flex-start" minHeight={45}>
              {icon}
              <YStack flex={1} minWidth={0} gap={4}>
                <XStack gap={8} alignItems="flex-start" minWidth={0}>
                  <Text
                    minWidth={0}
                    flex={1}
                    flexShrink={1}
                    maxWidth="100%"
                    numberOfLines={2}
                    accessibilityLabel={title}
                    fontSize={14}
                    lineHeight={20}
                    fontWeight="600"
                    textAlign="left"
                  >
                    {title}
                  </Text>
                  <TaskStatusChip status={status} tone={tone} />
                </XStack>
                {metadata}
              </YStack>
            </XStack>
            {steps && (
              <XStack minHeight={20} alignItems="center" gap={0} accessibilityLabel={t('Tiến trình công việc')}>
                {steps.map((step, index) => (
                  <YStack key={step.label} flex={1} minWidth={0} gap={6}>
                    <XStack alignItems="center">
                      <YStack
                        flex={1}
                        height={2}
                        backgroundColor={
                          index === 0
                            ? 'transparent'
                            : step.reached && steps[index - 1]?.reached
                              ? '$primary'
                              : '$operationsBorderThemed'
                        }
                      />
                      <YStack
                        width={16}
                        height={16}
                        flexShrink={0}
                        borderRadius={8}
                        borderWidth={1}
                        borderColor={step.reached ? '$primary' : '$operationsBorderThemed'}
                        backgroundColor={step.reached ? '$primary' : 'transparent'}
                        alignItems="center"
                        justifyContent="center"
                      >
                        {step.reached && <Check size={12} color="$primaryForeground" />}
                      </YStack>
                      <YStack
                        flex={1}
                        height={2}
                        backgroundColor={
                          index === steps.length - 1
                            ? 'transparent'
                            : step.reached && steps[index + 1]?.reached
                              ? '$primary'
                              : '$operationsBorderThemed'
                        }
                      />
                    </XStack>
                    <Text
                      flexShrink={1}
                      fontSize={11}
                      lineHeight={16}
                      textAlign="center"
                      fontWeight={step.reached ? '600' : '400'}
                      color={step.reached ? '$operationsAccentThemed' : '$operationsTextMutedThemed'}
                    >
                      {step.label}
                    </Text>
                  </YStack>
                ))}
              </XStack>
            )}
          </YStack>
        </OpenSurface>
        {actions && (
          <YStack flexShrink={0} paddingTop={4}>
            {actions}
          </YStack>
        )}
      </XStack>
      {footer}
    </YStack>
  );
}
