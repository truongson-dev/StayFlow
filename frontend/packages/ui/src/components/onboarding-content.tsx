import { ScrollView, XStack, YStack } from 'tamagui';
import { ArrowRight, Compass, X } from '../icons';
import { Button } from './button';
import { Text } from './typography';
import { useUiText } from '../i18n';
import {
  onboardingChapters,
  onboardingProgress,
  type OnboardingGuideProps,
  type OnboardingStep,
} from './onboarding-types';

/**
 * Shared card and actions; hosts only own platform positioning, focus and motion. `compact` (the native sheet) is a
 * short card: counter, title and a body clamped to three lines (no progress bar, example or closing hint), or for the
 * welcome a title over a topic list that scrolls inside `maxHeight`, with the actions always in view.
 */
export function OnboardingContent({
  step,
  steps,
  position,
  count,
  maxHeight,
  compact = false,
  onNext,
  onBack,
  onSkip,
  onComplete,
  onPause,
  onSelectStep,
  onResume,
  resumePosition,
}: Omit<OnboardingGuideProps, 'position'> & {
  step?: OnboardingStep;
  position: number;
  count: number;
  maxHeight?: number;
  compact?: boolean;
}) {
  const t = useUiText();
  const welcome = position < 0 || count === 0;
  const complete = count === 0 || (!welcome && position >= count - 1);
  const chapters = onboardingChapters(steps);
  const progress = onboardingProgress(steps, position);
  const canResume =
    onResume &&
    resumePosition !== null &&
    resumePosition !== undefined &&
    resumePosition >= 0 &&
    resumePosition < count;
  const start = onSelectStep ? () => onSelectStep(0) : onNext;
  const skip = (
    <Button
      intent="ghost"
      iconOnly
      height={44}
      width={44}
      testID="onboarding-skip"
      aria-label={t('Bỏ qua hướng dẫn')}
      onPress={onSkip}
    >
      <X size={18} />
    </Button>
  );
  const resume =
    welcome && canResume ? (
      <Button intent="ghost" justifyContent="flex-start" paddingHorizontal={0} onPress={onResume}>
        {t('Tiếp tục hướng dẫn')}
        <ArrowRight size={16} color="$primary" />
      </Button>
    ) : null;
  const topics =
    welcome && chapters.length > 0 && onSelectStep ? (
      <YStack gap={4}>
        <Text muted fontSize={12}>
          {t('Chọn nội dung cần xem')}
        </Text>
        {chapters.map((chapter) => (
          <Button
            key={chapter.id}
            intent="ghost"
            height="auto"
            minHeight={44}
            paddingHorizontal={0}
            justifyContent="flex-start"
            onPress={() => onSelectStep(chapter.position)}
          >
            <Text flex={1} minWidth={0} color="$primary" fontSize={14} lineHeight={20}>
              {chapter.title}
            </Text>
            <Text muted fontSize={12}>
              {t('{0} bước', chapter.count)}
            </Text>
          </Button>
        ))}
      </YStack>
    ) : null;
  const actions = (
    <XStack justifyContent="space-between" alignItems="center" gap={6} flexShrink={0}>
      {!welcome && onPause && (
        <Button intent="ghost" paddingHorizontal={8} onPress={onBack}>
          {t('Quay lại')}
        </Button>
      )}
      <Button intent="ghost" paddingHorizontal={8} onPress={onPause ?? (welcome || position === 0 ? onSkip : onBack)}>
        {t(onPause ? 'Để sau' : welcome || position === 0 ? 'Bỏ qua' : 'Quay lại')}
      </Button>
      <Button intent="primary" paddingHorizontal={12} onPress={complete ? onComplete : welcome ? start : onNext}>
        {t(complete ? 'Hoàn tất' : welcome ? 'Bắt đầu' : 'Tiếp theo')}
        <ArrowRight size={16} color="$primaryForeground" />
      </Button>
    </XStack>
  );
  if (compact) {
    const counter = `${step?.chapter ? `${step.chapter.title} · ` : ''}${progress.position + 1} / ${progress.count}`;
    return (
      <YStack gap={8} padding={16} flexShrink={1} maxHeight={maxHeight}>
        <XStack alignItems="center" gap={8}>
          <YStack flex={1} minWidth={0}>
            {!welcome && (
              <Text muted fontSize={12} numberOfLines={1}>
                {counter}
              </Text>
            )}
            <Text
              testID={welcome ? 'onboarding-welcome' : 'onboarding-title'}
              role="heading"
              aria-level={2}
              accessibilityRole="header"
              fontSize={16}
              lineHeight={22}
              fontWeight="700"
              numberOfLines={2}
            >
              {welcome ? t('Làm quen với StayFlow') : step?.title}
            </Text>
          </YStack>
          {skip}
        </XStack>
        {welcome ? (
          <ScrollView flexShrink={1}>
            <YStack gap={8}>
              <Text muted fontSize={13} lineHeight={19}>
                {t('Đi theo từng chặng, hoặc chọn phần bạn cần.')}
              </Text>
              {resume}
              {topics}
            </YStack>
          </ScrollView>
        ) : (
          <Text muted fontSize={13} lineHeight={19} numberOfLines={3} flexShrink={1}>
            {step?.description}
          </Text>
        )}
        {actions}
      </YStack>
    );
  }
  return (
    <YStack gap={14} padding={20} flexShrink={1} maxHeight={maxHeight}>
      <XStack alignItems="center" justifyContent="space-between" gap={12}>
        <YStack flex={1} minWidth={0} gap={2}>
          {step?.chapter && !welcome && (
            <Text fontSize={12} fontWeight="600">
              {step.chapter.title}
            </Text>
          )}
          <Text muted fontSize={12}>
            {welcome ? t('Hướng dẫn nhanh') : `${progress.position + 1} / ${progress.count}`}
          </Text>
        </YStack>
        {skip}
      </XStack>
      {!welcome && (
        <XStack
          gap={4}
          role="progressbar"
          aria-label={t('Tiến độ hướng dẫn')}
          aria-valuemin={0}
          aria-valuemax={progress.count}
          aria-valuenow={progress.position + 1}
        >
          {Array.from({ length: progress.count }, (_, index) => (
            <YStack
              key={index}
              flex={1}
              height={3}
              borderRadius={4}
              backgroundColor={index <= progress.position ? '$primary' : '$subtle'}
            />
          ))}
        </XStack>
      )}
      <ScrollView key={step?.id ?? 'welcome'} flexShrink={1}>
        <YStack gap={16}>
          {welcome && (
            <YStack alignSelf="center" padding={14} borderRadius={48} backgroundColor="$subtle">
              <Compass size={36} color="$primary" />
            </YStack>
          )}
          <YStack gap={8}>
            <Text
              testID={welcome ? 'onboarding-welcome' : 'onboarding-title'}
              role="heading"
              aria-level={2}
              accessibilityRole="header"
              fontSize={20}
              lineHeight={26}
              fontWeight="700"
            >
              {welcome ? t('Làm quen với StayFlow') : step?.title}
            </Text>
            <Text muted fontSize={14} lineHeight={21}>
              {welcome ? t('Đi theo từng chặng, hoặc chọn phần bạn cần.') : step?.description}
            </Text>
          </YStack>
          {resume}
          {topics}
          {!welcome && step?.example && (
            <YStack gap={10} padding={12} backgroundColor="$subtle" borderRadius={12} testID="onboarding-example">
              <Text color="$primary" fontSize={12} fontWeight="600">
                {t('Minh họa')}
              </Text>
              {step.example.rows.map((row, index) => (
                <XStack key={index} gap={12} alignItems="flex-start">
                  <Text muted flex={1} minWidth={0} fontSize={13} lineHeight={19}>
                    {row.label}
                  </Text>
                  <Text flex={1} minWidth={0} fontSize={13} lineHeight={19} fontWeight="600" textAlign="right">
                    {row.value}
                  </Text>
                </XStack>
              ))}
              {step.example.note && (
                <Text muted fontSize={12} lineHeight={18}>
                  {step.example.note}
                </Text>
              )}
            </YStack>
          )}
          {!welcome && position === count - 1 && (
            <Text muted fontSize={12}>
              {t('Xem lại hướng dẫn trong Cài đặt.')}
            </Text>
          )}
        </YStack>
      </ScrollView>
      {actions}
    </YStack>
  );
}
