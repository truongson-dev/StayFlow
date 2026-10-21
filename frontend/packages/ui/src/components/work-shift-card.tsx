import { useState, type ReactNode } from 'react';
import { Slider, XStack, YStack } from 'tamagui';
import { ChoicePicker } from './choice-picker';
import { useReducedMotion } from './use-reduced-motion';
import { useUiText } from '../i18n/use-ui-text';
import { Card } from './card';
import { FieldGroup } from './field-group';
import { Button } from './button';
import { Text } from './typography';
import { Clock } from '../icons';

/** Presentation only: callers supply duty state, allowed durations and actions. */
export function WorkShiftCard<TValue extends number>(p: {
  /** Dialogs already supply a surface; standalone screens retain the card. */
  appearance?: 'card' | 'plain';
  title: string;
  description: string;
  detail?: string;
  choices: readonly { value: TValue; label: string }[];
  customDuration?: { minMinutes: number; maxMinutes: number; stepMinutes: number };
  onStartCustom?: (minutes: number) => void;
  selectedLabel: string;
  startLabel: string;
  endLabel: string;
  retryLabel: string;
  loadingLabel: string;
  active: boolean;
  loading: boolean;
  busy: boolean;
  error?: ReactNode;
  /** Allows a dialog to keep the primary action outside its scrolling content. */
  renderActions?: (actions: ReactNode) => ReactNode;
  onStart: (value: TValue) => void;
  onEnd: () => void;
  onRetry: () => void;
}) {
  const [selected, setSelected] = useState<TValue | null>(null);
  const t = useUiText();
  const reduced = useReducedMotion();
  const [custom, setCustom] = useState(false);
  const limits = p.customDuration;
  const [minutes, setMinutes] = useState<number | null>(null);
  const customAvailable = !!limits && !!p.onStartCustom;
  const customMinutes =
    minutes ??
    (limits
      ? limits.minMinutes +
        Math.floor((limits.maxMinutes - limits.minMinutes) / limits.stepMinutes / 2) * limits.stepMinutes
      : 0);
  const formatDuration = (value: number) =>
    value % 60 ? t('{0} giờ {1} phút', Math.floor(value / 60), value % 60) : t('{0} giờ', value / 60);
  const customValid =
    customAvailable &&
    limits &&
    customMinutes >= limits.minMinutes &&
    customMinutes <= limits.maxMinutes &&
    (customMinutes - limits.minMinutes) % limits.stepMinutes === 0;
  const valid = selected !== null && p.choices.some((choice) => choice.value === selected);
  // Start is never locked for a missing choice: a press explains it under the choices (D1).
  const [attempted, setAttempted] = useState(false);
  const missing =
    attempted && !(custom ? customValid : valid) ? t('Chọn thời lượng làm việc để bắt đầu ca.') : undefined;
  const Frame = p.appearance === 'plain' ? YStack : Card;
  const renderActions = p.renderActions ?? ((actions: ReactNode) => actions);
  return (
    <Frame padding={p.appearance === 'plain' ? 0 : 16} gap={16} minWidth={0}>
      {(p.active || p.appearance !== 'plain') && (
        <XStack gap={10} alignItems="center">
          <Clock size={22} color="$primary" />
          <Text flex={1} minWidth={0} fontWeight="700">
            {p.title}
          </Text>
          {p.active && (
            <Button intent="outline" disabled={p.busy} onPress={p.onEnd}>
              {p.endLabel}
            </Button>
          )}
        </XStack>
      )}
      <Text color="$muted">{p.active ? p.description : t('Chọn thời lượng làm việc.')}</Text>
      {p.detail && (
        <Text variant="caption" color="$muted">
          {p.detail}
        </Text>
      )}
      {p.loading ? (
        <Text role="status">{p.loadingLabel}</Text>
      ) : !p.active && !p.error ? (
        <YStack gap={20}>
          <FieldGroup name="duration" label={p.selectedLabel} error={missing}>
            <ChoicePicker
              label={p.selectedLabel}
              value={custom ? 'custom' : selected === null ? '' : String(selected)}
              disabled={p.busy}
              options={[
                ...p.choices.map((choice) => ({ value: String(choice.value), label: choice.label })),
                ...(customAvailable ? [{ value: 'custom', label: t('Tùy chỉnh') }] : []),
              ]}
              onValueChange={(value) => {
                setCustom(value === 'custom');
                if (value !== 'custom') {
                  const choice = p.choices.find((item) => String(item.value) === value);
                  if (choice) setSelected(choice.value);
                }
              }}
            />
          </FieldGroup>
          {custom && customAvailable && limits && (
            <YStack
              gap={8}
              transition={reduced ? null : 'quick'}
              enterStyle={reduced ? undefined : { opacity: 0, y: -4 }}
            >
              <XStack alignItems="center" justifyContent="space-between" gap={8}>
                <Text color="$muted">{t('Thời lượng')}</Text>
                <Text color="$actionTextThemed" fontWeight="600" aria-live="polite">
                  {formatDuration(customMinutes)}
                </Text>
              </XStack>
              <YStack paddingHorizontal={12}>
                <Slider
                  min={limits.minMinutes}
                  max={limits.maxMinutes}
                  step={limits.stepMinutes}
                  value={[customMinutes]}
                  disabled={p.busy}
                  height={36}
                  position="relative"
                  flexDirection="row"
                  alignItems="center"
                  onValueChange={(values) => {
                    if (!p.busy && values[0] !== undefined) setMinutes(values[0]);
                  }}
                >
                  <Slider.Track
                    unstyled
                    width="100%"
                    height={4}
                    maxHeight={4}
                    marginVertical={16}
                    backgroundColor="$borderColor"
                    borderRadius="$radius.circle"
                  >
                    <Slider.TrackActive unstyled backgroundColor="$primary" />
                  </Slider.Track>
                  <Slider.Thumb
                    unstyled
                    index={0}
                    // The thumb must overlay the track; all surrounding content remains in flex flow.
                    position="absolute"
                    circular
                    size={24}
                    backgroundColor="$surface"
                    borderWidth={2}
                    shadowColor="$primary"
                    shadowOffset={{ width: 0, height: 2 }}
                    shadowOpacity={0.16}
                    shadowRadius={4}
                    hoverStyle={{ backgroundColor: '$surface', borderColor: '$primary' }}
                    pressStyle={{ backgroundColor: '$surface', borderColor: '$primary' }}
                    focusVisibleStyle={{
                      outlineColor: '$primary',
                      outlineWidth: 2,
                      outlineStyle: 'solid',
                      outlineOffset: 3,
                    }}
                    borderColor="$primary"
                    aria-label={t('Thời lượng')}
                    aria-valuetext={formatDuration(customMinutes)}
                  />
                </Slider>
                <XStack justifyContent="space-between" alignItems="flex-start" aria-hidden>
                  {Array.from(
                    { length: Math.floor((limits.maxMinutes - limits.minMinutes) / limits.stepMinutes) + 1 },
                    (_, index) => (
                      <YStack
                        key={index}
                        width={1}
                        height={index % 2 === 0 ? 10 : 5}
                        backgroundColor="$muted"
                        opacity={0.5}
                      />
                    ),
                  )}
                </XStack>
              </YStack>
              <XStack justifyContent="space-between" aria-hidden>
                <Text variant="caption" color="$muted">
                  {formatDuration(limits.minMinutes)}
                </Text>
                <Text variant="caption" color="$muted">
                  {formatDuration(limits.maxMinutes)}
                </Text>
              </XStack>
            </YStack>
          )}
          {renderActions(
            <Button
              testID="work-shift-start"
              borderRadius="$radius.circle"
              disabled={p.busy}
              onPress={() => {
                setAttempted(true);
                if (custom) {
                  if (customValid) p.onStartCustom?.(customMinutes);
                } else if (valid && selected !== null) p.onStart(selected);
              }}
            >
              {p.startLabel}
            </Button>,
          )}
        </YStack>
      ) : null}
      {p.error && (
        <YStack gap={8}>
          {p.error}
          <Button intent="outline" disabled={p.busy} onPress={p.onRetry}>
            {p.retryLabel}
          </Button>
        </YStack>
      )}
    </Frame>
  );
}
