import { Text, XStack, YStack } from 'tamagui';
import type { Clock } from '../icons';
import { ActivityIndicator } from './activity-indicator.web';
import type { ReactNode } from 'react';

export interface ProgressStep {
  id?: string;
  label: string;
  detail?: string;
  icon: typeof Clock;
  tone: 'done' | 'current' | 'upcoming' | 'cancelled';
  animate?: boolean;
  action?: ReactNode;
  /** Keep a confirmation step visibly pending instead of showing a completed check mark. */
  numbered?: boolean;
}

/** Compact milestone presentation; callers own lifecycle meaning and translated copy. */
export function ProgressSteps({
  steps,
  label,
  orientation = 'horizontal',
  compact = false,
  prominent = false,
  indicator = 'icon',
}: {
  steps: readonly ProgressStep[];
  label: string;
  orientation?: 'horizontal' | 'vertical';
  /** Reduce vertical milestone spacing in narrow dialogs. */
  compact?: boolean;
  /** Larger horizontal indicators for a focused modal workflow. */
  prominent?: boolean;
  /** Stable stage numbers for a form wizard; task milestones keep their icons. */
  indicator?: 'icon' | 'number';
}) {
  if (orientation === 'vertical')
    return (
      <YStack role="list" aria-label={label}>
        {steps.map((step, index) => {
          const Icon = step.icon;
          const done = step.tone === 'done';
          return (
            <XStack
              key={step.id ?? step.label}
              role="listitem"
              gap={16}
              minHeight={compact ? 72 : 88}
              aria-current={step.tone === 'current' ? 'step' : undefined}
            >
              <YStack alignItems="center" width={compact ? 30 : 38} flexShrink={0}>
                <YStack
                  width={compact ? 30 : 38}
                  height={compact ? 30 : 38}
                  borderRadius="$circle"
                  alignItems="center"
                  justifyContent="center"
                  backgroundColor={done ? '$primary' : '$background'}
                  borderWidth={1}
                  borderColor={done ? '$primary' : '$borderColor'}
                >
                  {step.tone === 'current' && step.animate !== false ? (
                    <ActivityIndicator size={compact ? 30 : 38}>
                      <Icon size={20} color="$actionTextThemed" />
                    </ActivityIndicator>
                  ) : (
                    <Icon size={20} color={done ? '$primaryForeground' : '$actionTextThemed'} />
                  )}
                </YStack>
                {index < steps.length - 1 && <YStack flex={1} width={2} backgroundColor="$borderColor" aria-hidden />}
              </YStack>
              <YStack flex={1} minWidth={0} paddingTop={compact ? 3 : 6} paddingBottom={compact ? 16 : 20} gap={6}>
                <Text fontSize={15} fontWeight="600">
                  {step.label}
                </Text>
                {step.detail && (
                  <Text fontSize={13} lineHeight={20} color="$muted">
                    {step.detail}
                  </Text>
                )}
                {step.action}
              </YStack>
            </XStack>
          );
        })}
      </YStack>
    );
  return (
    <XStack role="list" aria-label={label} flexShrink={0}>
      {steps.map((step, index) => {
        const Icon = step.icon;
        const current = step.tone === 'current' || step.tone === 'cancelled';
        const completed = step.tone === 'done' && indicator !== 'number';
        const cancelled = step.tone === 'cancelled';
        return (
          <YStack
            key={step.id ?? step.label}
            role="listitem"
            aria-current={current ? 'step' : undefined}
            flex={1}
            minWidth={0}
            gap={4}
          >
            <XStack alignItems="center">
              <YStack
                flex={1}
                height={2}
                backgroundColor={
                  index === 0
                    ? 'transparent'
                    : completed && steps[index - 1]?.tone === 'done'
                      ? '$primary'
                      : '$borderColor'
                }
                aria-hidden
              />
              <YStack
                width={prominent ? 40 : 28}
                height={prominent ? 40 : 28}
                borderRadius="$radius.circle"
                backgroundColor={
                  completed || ((prominent || indicator === 'number') && current && !step.numbered)
                    ? '$primary'
                    : '$subtle'
                }
                borderWidth={prominent && current && step.numbered ? 2 : 0}
                borderColor="$primary"
                alignItems="center"
                justifyContent="center"
                aria-hidden
              >
                {indicator === 'number' ? (
                  <Text fontWeight="700" fontSize={14} color={current || completed ? '$primaryForeground' : '$muted'}>
                    {index + 1}
                  </Text>
                ) : step.numbered && current ? (
                  <Text fontWeight="700" fontSize={prominent ? 18 : 14} color="$actionTextThemed">
                    {index + 1}
                  </Text>
                ) : current && !cancelled && step.animate !== false ? (
                  <ActivityIndicator size={prominent ? 40 : 28} label={step.label}>
                    <Icon size={prominent ? 20 : 16} color={prominent ? '$primaryForeground' : '$actionTextThemed'} />
                  </ActivityIndicator>
                ) : (
                  <Icon
                    size={prominent ? 20 : 16}
                    color={
                      cancelled
                        ? '$mobileDanger'
                        : completed || (prominent && current)
                          ? '$primaryForeground'
                          : current
                            ? '$actionTextThemed'
                            : '$muted'
                    }
                  />
                )}
              </YStack>
              <YStack
                flex={1}
                height={2}
                backgroundColor={
                  index === steps.length - 1
                    ? 'transparent'
                    : completed && steps[index + 1]?.tone === 'done'
                      ? '$primary'
                      : '$borderColor'
                }
                aria-hidden
              />
            </XStack>
            <Text
              fontSize={prominent ? 14 : 12}
              lineHeight={prominent ? 20 : 16}
              numberOfLines={3}
              textAlign="center"
              fontWeight={current ? '700' : '400'}
              color={cancelled ? '$actionDangerTextThemed' : completed || current ? '$actionTextThemed' : '$muted'}
            >
              {step.label}
            </Text>
            {step.detail && (
              <Text fontSize={11} lineHeight={16} textAlign="center" color="$muted">
                {step.detail}
              </Text>
            )}
          </YStack>
        );
      })}
    </XStack>
  );
}
