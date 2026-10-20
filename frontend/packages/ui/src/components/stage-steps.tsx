import { useMedia, XStack, YStack } from 'tamagui';
import { Check } from '../icons';
import { useUiText } from '../i18n/use-ui-text';
import { Text } from './typography';

function Marker({ step, done, waiting }: { step: number; done: boolean; waiting: boolean }) {
  return (
    <YStack
      width={26}
      height={26}
      borderRadius={13}
      alignItems="center"
      justifyContent="center"
      flexShrink={0}
      // Done is filled, waiting is amber, and a step not reached yet is only outlined.
      borderWidth={done ? 0 : waiting ? 2 : 1.5}
      borderColor={done ? undefined : waiting ? '$desktopCautionBorder' : '$muted'}
      backgroundColor={done ? '$primary' : waiting ? '$desktopCautionSurface' : '$background'}
    >
      {done ? (
        <Check size={14} color="$primaryForeground" />
      ) : (
        <Text fontSize={12} fontWeight="700" color={waiting ? '$desktopCautionText' : '$muted'}>
          {step}
        </Text>
      )}
    </YStack>
  );
}

/**
 * Where a request or job stands in a fixed run of steps: the steps before `current` are done (a tick), `current` is
 * the one waiting (amber) and the rest are still ahead (outlined). Display only; it offers no navigation.
 */
export function StageSteps({
  labels,
  current,
  labelPlacement = 'side',
}: {
  labels: readonly string[];
  /** One-based step in progress; a number past the last label marks every step done. */
  current: number;
  /**
   * `side` puts each label beside its marker on one line (a banner or a row); `below` gives every step an equal
   * column with its label under the marker (a dialog). `side` falls back to `below` on a narrow screen, where
   * the labels would not fit on one line.
   */
  labelPlacement?: 'side' | 'below';
}) {
  const t = useUiText();
  const media = useMedia();
  const below = labelPlacement === 'below' || media.formNarrow;
  const last = labels.length - 1;
  return (
    <XStack role="list" alignItems={below ? 'flex-start' : 'center'} gap={below ? 0 : 8} minWidth={0}>
      {labels.map((label, index) => {
        const step = index + 1;
        const done = step < current;
        const waiting = step === current;
        const labelColor = done || waiting ? '$color' : '$muted';
        const accessibility = {
          role: 'listitem',
          'aria-current': waiting ? 'step' : undefined,
          'aria-label': t('Bước {0}: {1}', step, label),
        } as const;
        if (below)
          return (
            <YStack key={label} {...accessibility} flex={1} flexBasis={0} minWidth={0} alignItems="center" gap={6}>
              <XStack alignItems="center" alignSelf="stretch">
                <YStack
                  flex={1}
                  height={1}
                  backgroundColor={index === 0 ? 'transparent' : step <= current ? '$primary' : '$borderColor'}
                />
                <Marker step={step} done={done} waiting={waiting} />
                <YStack
                  flex={1}
                  height={1}
                  backgroundColor={index === last ? 'transparent' : done ? '$primary' : '$borderColor'}
                />
              </XStack>
              <Text fontSize={13} textAlign="center" color={labelColor} paddingHorizontal={4}>
                {label}
              </Text>
            </YStack>
          );
        return (
          <XStack
            key={label}
            {...accessibility}
            flexGrow={index < last ? 1 : 0}
            flexShrink={0}
            alignItems="center"
            gap={8}
          >
            <Marker step={step} done={done} waiting={waiting} />
            <Text flexShrink={0} fontSize={13} color={labelColor}>
              {label}
            </Text>
            {index < last && (
              <YStack flex={1} minWidth={12} height={1} backgroundColor={done ? '$primary' : '$borderColor'} />
            )}
          </XStack>
        );
      })}
    </XStack>
  );
}
