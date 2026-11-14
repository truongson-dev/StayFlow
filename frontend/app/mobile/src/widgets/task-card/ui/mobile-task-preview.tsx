import type { ComponentProps } from 'react';
import { Platform } from 'react-native';
import { Check, InteractionRow, Stack, Text, XStack, type TaskPreview } from '@di/ui';
import { mobileDarkCardFrame, useMobileText } from '../../../shared/lib';
import { MobileTaskStatusChip } from './mobile-task-status-chip';

type Props = Omit<ComponentProps<typeof TaskPreview>, 'actions'>;

/** Mobile typography with the existing card, metadata, footer and progress geometry. */
export function MobileTaskPreview({ title, metadata, icon, status, tone, steps, openLabel, onOpen, footer }: Props) {
  const { t } = useMobileText();
  const OpenSurface = onOpen ? InteractionRow : Stack;
  return (
    <Stack
      width="100%"
      backgroundColor="$background"
      borderWidth={1}
      borderRadius={10}
      borderColor="$operationsBorderThemed"
      padding={4}
      gap={4}
      $theme-dark={mobileDarkCardFrame}
    >
      <XStack gap={4} alignItems="flex-start">
        <OpenSurface
          flex={1}
          minWidth={0}
          minHeight={64}
          paddingHorizontal={Platform.OS === 'web' ? 12 : 8}
          paddingVertical={10}
          borderRadius={8}
          aria-label={openLabel}
          onPress={onOpen}
        >
          <Stack width="100%" gap={6}>
            <XStack gap={10} alignItems="flex-start" minHeight={45}>
              {icon}
              <Stack flex={1} minWidth={0} gap={4}>
                <XStack gap={8} alignItems="flex-start" minWidth={0}>
                  <Text
                    minWidth={0}
                    flex={1}
                    flexShrink={1}
                    maxWidth="100%"
                    numberOfLines={2}
                    accessibilityLabel={title}
                    fontSize={15}
                    lineHeight={22}
                    fontWeight="bold"
                    color="$mobileTextPrimary"
                    textAlign="left"
                  >
                    {title}
                  </Text>
                  <MobileTaskStatusChip status={status} tone={tone} />
                </XStack>
                {metadata}
              </Stack>
            </XStack>
            {steps && (
              <XStack minHeight={20} alignItems="center" gap={0} accessibilityLabel={t('Tiến trình công việc')}>
                {steps.map((step, index) => (
                  <Stack key={step.label} flex={1} minWidth={0} gap={6}>
                    <XStack alignItems="center">
                      <Stack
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
                      <Stack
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
                      </Stack>
                      <Stack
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
                      fontSize={14}
                      lineHeight={20}
                      textAlign="center"
                      fontWeight={step.reached ? '600' : '400'}
                      color={step.reached ? '$operationsAccentThemed' : '$operationsTextMutedThemed'}
                    >
                      {step.label}
                    </Text>
                  </Stack>
                ))}
              </XStack>
            )}
          </Stack>
        </OpenSurface>
      </XStack>
      {footer}
    </Stack>
  );
}
