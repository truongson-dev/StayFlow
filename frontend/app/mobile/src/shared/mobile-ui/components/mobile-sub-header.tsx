import type { ComponentProps, ReactNode } from 'react';
import { mobileControlMetrics } from '../mobile-control-metrics';
import { isWeb, Text, XStack, YStack } from '../primitives';
import { Button } from '@di/ui';
import { ArrowLeft, ChevronDown } from '../icons';
import { useUiText } from '@di/ui';

/** Shared mobile back/title row; callers own navigation, status and actions. */
export function MobileSubHeader({
  title,
  titleId,
  titleTabIndex,
  onBack,
  backLabel,
  busy,
  onTitlePress,
  titleLabel,
  subtitle,
  action,
  presentation = 'default',
  centered = false,
  compact = false,
  headingLevel,
  titleFontWeight = '700',
  titleFontSize,
  titleLineHeight,
}: {
  title?: string;
  titleId?: string;
  titleTabIndex?: number;
  onBack?: () => void;
  backLabel?: string;
  busy?: boolean;
  onTitlePress?: () => void;
  titleLabel?: string;
  subtitle?: ReactNode;
  action?: ReactNode;
  presentation?: 'default' | 'guest' | 'operations' | 'primary';
  centered?: boolean;
  compact?: boolean;
  headingLevel?: 1 | 2 | 3;
  titleFontWeight?: ComponentProps<typeof Text>['fontWeight'];
  titleFontSize?: ComponentProps<typeof Text>['fontSize'];
  titleLineHeight?: ComponentProps<typeof Text>['lineHeight'];
}) {
  const t = useUiText();
  const guest = presentation === 'guest';
  const operations = presentation === 'operations';
  const primary = presentation === 'primary';
  const titleProps = {
    fontSize: titleFontSize ?? (operations ? 24 : guest ? 22 : 18),
    lineHeight: titleLineHeight ?? (operations ? 32 : guest ? 28 : 25),
    color: primary ? ('$surfaceWhite' as const) : guest ? ('$color' as const) : ('$mobileTextPrimary' as const),
    numberOfLines: guest ? 2 : 1,
    textAlign: centered ? ('center' as const) : ('left' as const),
    ...(headingLevel ? { role: 'heading' as const, 'aria-level': headingLevel } : {}),
  };
  return (
    <XStack
      gap={operations ? 10 : 8}
      alignItems="center"
      minHeight={!isWeb ? mobileControlMetrics.header : operations ? 64 : guest ? 44 : compact ? 36 : 48}
      {...(guest || operations ? { flexShrink: 0 } : {})}
    >
      {onBack && (
        <Button
          intent="ghost"
          iconOnly
          compactIcon={guest || operations}
          disabled={busy}
          aria-label={backLabel ?? t('Quay lại')}
          onPress={onBack}
        >
          <ArrowLeft
            size={!isWeb ? mobileControlMetrics.icon : operations ? 24 : 22}
            color={primary ? '$surfaceWhite' : '$actionTextThemed'}
          />
        </Button>
      )}
      <YStack flex={1} minWidth={0} gap={2} paddingRight={centered && onBack && !action ? 44 : 0}>
        {title &&
          (onTitlePress ? (
            <Button
              intent="ghost"
              padding={0}
              height={compact ? 25 : undefined}
              minHeight={compact ? 25 : isWeb ? 48 : mobileControlMetrics.header}
              hitSlop={compact ? { top: 10, bottom: 10, left: 4, right: 4 } : undefined}
              justifyContent="flex-start"
              disabled={busy}
              aria-label={titleLabel ?? title}
              onPress={onTitlePress}
            >
              <Text id={titleId} tabIndex={titleTabIndex} flexShrink={1} fontWeight={titleFontWeight} {...titleProps}>
                {title}
              </Text>
              <ChevronDown size={16} color={primary ? '$surfaceWhite' : '$mobileTextPrimary'} />
            </Button>
          ) : (
            <Text id={titleId} tabIndex={titleTabIndex} fontWeight={titleFontWeight} {...titleProps}>
              {title}
            </Text>
          ))}
        {subtitle}
      </YStack>
      {action && (
        <XStack flexShrink={0} alignItems="center">
          {action}
        </XStack>
      )}
    </XStack>
  );
}
