import { useMemo, useState, type ReactNode } from 'react';
import { PanResponder, type GestureResponderEvent } from 'react-native';
import {
  Button,
  Card,
  Clock,
  FieldGroup,
  LogOut,
  Text,
  XStack,
  YStack,
  useReducedMotion,
} from '../../../shared/mobile-ui';
import { useMobileText } from '../../../shared/lib';

export interface MobileWorkShiftCardProps<TValue extends number> {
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
  renderActions?: (actions: ReactNode) => ReactNode;
  onStart: (value: TValue) => void;
  onEnd: () => void;
  onRetry: () => void;
}

function MobileDurationSlider({
  min,
  max,
  step,
  value,
  disabled,
  onChange,
  label,
  valueText,
}: {
  min: number;
  max: number;
  step: number;
  value: number;
  disabled?: boolean;
  onChange: (value: number) => void;
  label: string;
  valueText: string;
}) {
  const [trackWidth, setTrackWidth] = useState(0);

  const calculateValue = (evt: GestureResponderEvent) => {
    if (disabled || trackWidth <= 0) return;
    const locationX = evt.nativeEvent.locationX;
    const ratio = Math.max(0, Math.min(1, locationX / trackWidth));
    const raw = min + ratio * (max - min);
    const stepped = Math.min(max, Math.max(min, min + Math.round((raw - min) / step) * step));
    onChange(stepped);
  };

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => !disabled,
        onMoveShouldSetPanResponder: () => !disabled,
        onPanResponderGrant: calculateValue,
        onPanResponderMove: calculateValue,
      }),
    [disabled, min, max, step, trackWidth, onChange],
  );

  const percent = max > min ? Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100)) : 0;
  const thumbOffset = trackWidth > 0 ? (trackWidth * percent) / 100 - 12 : 0;

  return (
    <YStack
      height={36}
      justifyContent="center"
      position="relative"
      onLayout={(e) => setTrackWidth(e.nativeEvent.layout.width)}
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ min, max, now: value, text: valueText }}
      {...panResponder.panHandlers}
    >
      <YStack height={4} width="100%" backgroundColor="$borderColor" borderRadius="$radius.circle" overflow="hidden">
        <YStack height="100%" width={`${percent}%`} backgroundColor="$primary" />
      </YStack>
      <YStack
        position="absolute"
        left={Math.max(0, Math.min(trackWidth - 24, thumbOffset))}
        width={24}
        height={24}
        borderRadius={12}
        backgroundColor="$surface"
        borderWidth={2}
        borderColor="$primary"
        shadowColor="$primary"
        shadowOffset={{ width: 0, height: 2 }}
        shadowOpacity={0.16}
        shadowRadius={4}
        elevation={3}
      />
    </YStack>
  );
}

export function MobileWorkShiftCard<TValue extends number>(p: MobileWorkShiftCardProps<TValue>) {
  const [selected, setSelected] = useState<TValue | null>(null);
  const { t } = useMobileText();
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
  const [attempted, setAttempted] = useState(false);
  const missing =
    attempted && !(custom ? customValid : valid) ? t('Chọn thời lượng làm việc để bắt đầu ca.') : undefined;

  const Frame = p.appearance === 'plain' ? YStack : Card;
  const renderActions = p.renderActions ?? ((actions: ReactNode) => actions);

  const allChoices: { value: TValue | 'custom'; label: string }[] = [
    ...p.choices,
    ...(customAvailable ? [{ value: 'custom' as const, label: t('Tùy chỉnh') }] : []),
  ];

  return (
    <Frame padding={p.appearance === 'plain' ? 0 : 16} gap={16} minWidth={0}>
      {(p.active || p.appearance !== 'plain') && (
        <XStack gap={10} alignItems="center">
          <Clock size={22} color="$primary" />
          <Text flex={1} minWidth={0} fontWeight="700">
            {p.title}
          </Text>
          {p.active && (
            <Button
              intent="danger"
              height={34}
              minHeight={34}
              paddingHorizontal={16}
              paddingVertical={0}
              gap={6}
              borderRadius="$radius.circle"
              borderColor="transparent"
              backgroundColor="$feedCount"
              color="$surfaceWhite"
              fontSize={13}
              fontWeight="bold"
              justifyContent="center"
              alignItems="center"
              disabled={p.busy}
              onPress={p.onEnd}
            >
              <LogOut size={16} color="$surfaceWhite" />
              <Text
                fontSize={13}
                lineHeight={16}
                fontWeight="bold"
                color="$surfaceWhite"
                textAlign="center"
                style={{ includeFontPadding: false }}
              >
                {p.endLabel}
              </Text>
            </Button>
          )}
        </XStack>
      )}
      <Text color="$muted">{p.active ? p.description : t('Chọn thời lượng làm việc.')}</Text>
      {p.detail && (
        <Text fontSize={12} color="$muted">
          {p.detail}
        </Text>
      )}
      {p.loading ? (
        <Text role="status">{p.loadingLabel}</Text>
      ) : !p.active && !p.error ? (
        <YStack gap={20}>
          <FieldGroup name="duration" label={p.selectedLabel} error={missing}>
            <XStack
              role="radiogroup"
              accessibilityRole="radiogroup"
              accessibilityLabel={p.selectedLabel}
              alignItems="center"
              justifyContent="space-between"
              gap={4}
              flexWrap="nowrap"
              paddingVertical={4}
            >
              {allChoices.map((choice) => {
                const isSelected =
                  (choice.value === 'custom' && custom) ||
                  (choice.value !== 'custom' && !custom && selected === choice.value);

                return (
                  <XStack
                    key={String(choice.value)}
                    role="radio"
                    accessibilityRole="radio"
                    accessibilityLabel={choice.label}
                    accessibilityState={{ selected: isSelected }}
                    aria-checked={isSelected}
                    alignItems="center"
                    gap={6}
                    flexShrink={0}
                    pressStyle={{ opacity: 0.7 }}
                    onPress={() => {
                      if (p.busy) return;
                      if (choice.value === 'custom') {
                        setCustom(true);
                      } else {
                        setCustom(false);
                        setSelected(choice.value);
                      }
                    }}
                  >
                    <YStack
                      width={18}
                      height={18}
                      borderRadius={9}
                      borderWidth={1.5}
                      borderColor={isSelected ? '$primary' : '$operationsInputBorderThemed'}
                      backgroundColor="$surfaceWhiteThemed"
                      alignItems="center"
                      justifyContent="center"
                      flexShrink={0}
                    >
                      {isSelected && <YStack width={9} height={9} borderRadius={4.5} backgroundColor="$primary" />}
                    </YStack>
                    <Text
                      fontSize={13}
                      lineHeight={18}
                      fontWeight={isSelected ? '600' : '400'}
                      color="$mobileTextPrimary"
                      style={{ whiteSpace: 'nowrap' }}
                    >
                      {choice.label}
                    </Text>
                  </XStack>
                );
              })}
            </XStack>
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
                <MobileDurationSlider
                  min={limits.minMinutes}
                  max={limits.maxMinutes}
                  step={limits.stepMinutes}
                  value={customMinutes}
                  disabled={p.busy}
                  label={t('Thời lượng')}
                  valueText={formatDuration(customMinutes)}
                  onChange={(val) => {
                    if (!p.busy) setMinutes(val);
                  }}
                />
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
                <Text fontSize={11} color="$muted">
                  {formatDuration(limits.minMinutes)}
                </Text>
                <Text fontSize={11} color="$muted">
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
