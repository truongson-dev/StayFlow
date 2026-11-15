import { useId, useState, type ReactNode } from 'react';
import { Button, YStack, type ButtonProps } from '@di/ui';
import { Text } from '@di/ui';
import { ChevronDown } from '../icons';
import { insetFocus, outsetFocus } from './interaction-feedback';
import { useControlGeometry } from './control-density';
function Trigger(props: ButtonProps) {
  return (
    <Button
      unstyled
      minHeight={60}
      width="100%"
      minWidth={0}
      borderWidth={0}
      flexDirection="row"
      alignItems="center"
      justifyContent="space-between"
      backgroundColor="transparent"
      padding={12}
      gap={12}
      focusVisibleStyle={insetFocus}
      hoverStyle={{ backgroundColor: '$subtle' }}
      pressStyle={{ opacity: 0.8 }}
      {...props}
    />
  );
}
/** A labelled expandable region; it has no domain or persistence behavior. */
export function Disclosure({
  title,
  subtitle,
  leading,
  children,
  defaultOpen = false,
  plain = false,
  appearance = 'default',
  tone = 'default',
  titleFontWeight,
  titleFontSize,
}: {
  title: string;
  subtitle?: string;
  leading?: ReactNode;
  children: ReactNode;
  defaultOpen?: boolean;
  plain?: boolean;
  /** Unframed workspace section; children own their table or reading surface. */
  appearance?: 'default' | 'unboxed';
  /** Inverse headings sit on a branded or otherwise dark surface. */
  tone?: 'default' | 'inverse';
  titleFontWeight?: 'bold' | '600' | '700';
  titleFontSize?: number;
}) {
  const id = useId();
  const [open, setOpen] = useState(defaultOpen);
  const { height } = useControlGeometry();
  const unboxed = appearance === 'unboxed';
  const inverse = tone === 'inverse';
  return (
    <YStack
      minWidth={0}
      gap={unboxed ? 8 : 0}
      borderWidth={plain || unboxed ? 0 : 1}
      borderBottomWidth={unboxed ? 0 : 1}
      borderColor="$borderColor"
      borderRadius={plain || unboxed ? 0 : '$radius.surface'}
      overflow={unboxed ? 'visible' : 'hidden'}
      backgroundColor={unboxed ? 'transparent' : '$background'}
    >
      <Trigger
        aria-expanded={open}
        aria-controls={id}
        minHeight={unboxed ? (height ?? 44) : 60}
        paddingHorizontal={unboxed ? 0 : 12}
        paddingVertical={unboxed ? 8 : 12}
        // Unboxed, the title and chevron reach the edge: ring just outside rather than over them.
        {...(unboxed ? { focusVisibleStyle: outsetFocus } : {})}
        onPress={() => setOpen((value) => !value)}
      >
        {leading}
        <YStack flex={1} minWidth={0} gap="$xs" alignItems="flex-start">
          <Text
            fontSize={titleFontSize ?? (unboxed ? 14 : undefined)}
            lineHeight={titleFontSize ? titleFontSize + 5 : undefined}
            fontWeight={titleFontWeight ?? (inverse ? 'bold' : '600')}
            color={inverse ? '$surfaceWhite' : undefined}
            style={{ overflowWrap: 'anywhere' }}
          >
            {title}
          </Text>
          {subtitle && (
            <Text variant="caption" muted>
              {subtitle}
            </Text>
          )}
        </YStack>
        <YStack rotate={open ? '180deg' : '0deg'}>
          <ChevronDown size={20} color={inverse ? '$surfaceWhite' : unboxed ? '$primary' : '$muted'} />
        </YStack>
      </Trigger>
      {open && (
        <YStack
          id={id}
          role="region"
          aria-label={title}
          gap="$md"
          padding={unboxed ? 0 : '$md'}
          paddingTop={unboxed ? 0 : '$xs'}
        >
          {children}
        </YStack>
      )}
    </YStack>
  );
}
