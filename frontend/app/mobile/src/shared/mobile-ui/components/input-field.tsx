import { forwardRef, useState, type ComponentRef, type ReactNode } from 'react';
import { isWeb, XStack, type XStackProps } from '../primitives';

import { useControlGeometry } from './control-density';
import { Input, type InputProps } from '@di/ui';

export type InputFieldProps = Omit<InputProps, 'appearance'> & {
  appearance?: 'default' | 'desktop' | 'comfortable';
  startAdornment?: ReactNode;
  endAdornment?: ReactNode;
  adornmentWidth?: XStackProps['width'];
  containerProps?: XStackProps;
};

export const InputField = forwardRef<ComponentRef<typeof Input>, InputFieldProps>(function InputField(
  { appearance = 'default', startAdornment, endAdornment, adornmentWidth, containerProps, onFocus, onBlur, ...props },
  ref,
) {
  const [focused, setFocused] = useState(false);
  const desktop = appearance !== 'default';
  // Comfortable fields use a fixed one-pixel frame: changing border thickness on blur moves the text and trailing
  // controls by a pixel, which is especially visible on the login email and password-eye controls.
  const stableNativeFrame = appearance === 'comfortable';
  const { fieldHeight } = useControlGeometry();
  const height = isWeb ? (appearance === 'comfortable' ? 48 : 44) : fieldHeight!;
  return (
    <XStack
      alignItems="center"
      gap="$fieldGap"
      paddingHorizontal="$md"
      minHeight={!isWeb || desktop ? height : '$field'}
      borderWidth={focused && !isWeb && !stableNativeFrame ? 2 : 1}
      borderRadius={desktop ? (appearance === 'comfortable' ? 8 : 10) : '$field'}
      backgroundColor={
        desktop ? (appearance === 'comfortable' && !focused ? '$cardFooter' : '$surfaceWhiteThemed') : '$background'
      }
      borderColor={focused ? '$primary' : desktop && appearance !== 'comfortable' ? '$desktopBorder' : '$borderColor'}
      opacity={props.disabled ? 0.5 : 1}
      // Native keeps a fixed frame so the heavier focus stroke never shifts surrounding layout.
      height={!isWeb || desktop ? height : undefined}
      {...(desktop
        ? {
            outlineWidth: 0,
            boxShadow: focused ? '0 0 0 3px color-mix(in srgb, var(--primary) 14%, transparent)' : 'none',
          }
        : {})}
      {...containerProps}
    >
      {startAdornment && (
        <XStack flexShrink={0} width={adornmentWidth} alignItems="center">
          {startAdornment}
        </XStack>
      )}
      <Input
        ref={ref}
        flex={1}
        width={0}
        borderWidth={0}
        paddingHorizontal={0}
        backgroundColor="transparent"
        {...(!desktop && !isWeb ? { height: '100%' } : {})}
        {...props}
        {...(desktop
          ? {
              height: height - 2,
              minHeight: height - 2,
              borderRadius: 0,
              focusStyle: { borderWidth: 0, outlineWidth: 0, boxShadow: 'none' },
            }
          : {})}
        onFocus={(event) => {
          setFocused(true);
          onFocus?.(event as Parameters<NonNullable<typeof onFocus>>[0]);
        }}
        onBlur={(event) => {
          setFocused(false);
          onBlur?.(event as Parameters<NonNullable<typeof onBlur>>[0]);
        }}
      />
      {endAdornment && (
        <XStack flexShrink={0} alignItems="center">
          {endAdornment}
        </XStack>
      )}
    </XStack>
  );
});
