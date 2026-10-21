import { useContext } from 'react';
import { OverlayControlContext } from '../presentation-context';
import { Input as TamaguiInput, isWeb, styled, type GetProps } from 'tamagui';
import { useControlGeometry } from './control-density';

const InputFrame = styled(TamaguiInput, {
  name: 'UIInput',
  height: '$field',
  minWidth: 0,
  borderRadius: '$field',
  borderWidth: 1,
  borderColor: '$borderColor',
  backgroundColor: '$background',
  color: '$color',
  placeholderTextColor: '$placeholderColor',
  paddingHorizontal: '$md',
  paddingVertical: '$sm',
  fontSize: '$body',
  lineHeight: '$body',
  letterSpacing: 0,
  focusStyle: { borderColor: '$primary', outlineWidth: 0 },
  disabledStyle: { opacity: 0.5 },
  variants: {
    appearance: {
      search: { borderRadius: '$circle' },
      desktop: {
        backgroundColor: '$surfaceWhiteThemed',
        focusStyle: {
          borderColor: '$primary',
          outlineWidth: 0,
          boxShadow: 'inset 0 0 0 2px var(--primary)',
        },
        disabledStyle: { backgroundColor: '$desktopSurfaceMuted', color: '$muted', opacity: 1 },
      },
      embedded: {
        borderWidth: 0,
        backgroundColor: 'transparent',
        height: 40,
        padding: 0,
        flex: 1,
        minWidth: 0,
        focusStyle: { borderWidth: 0, outlineWidth: 0 },
      },
    },
  } as const,
});

// Native fields mark focus with a heavier stroke instead of a glow; borderless inputs stay borderless.
const nativeFocusStyle = { borderColor: '$primary', outlineWidth: 0, borderWidth: 2 } as const;

export const Input = InputFrame.styleable((props, ref) => {
  const desktop = useContext(OverlayControlContext);
  const { fieldHeight: height } = useControlGeometry();
  const nativeFocus = !isWeb && !desktop && props.borderWidth !== 0 && props.appearance !== 'embedded';
  return (
    <InputFrame
      ref={ref}
      {...(nativeFocus ? { focusStyle: nativeFocusStyle } : {})}
      {...(desktop
        ? ({
            height: isWeb ? 44 : height,
            minHeight: isWeb ? 44 : height,
            borderRadius: 10,
            fontSize: 14,
            backgroundColor: '$surfaceWhiteThemed',
            borderColor: '$desktopBorder',
            focusStyle: {
              borderColor: '$primary',
              outlineWidth: 0,
              boxShadow: 'inset 0 0 0 2px var(--primary)',
            },
            disabledStyle: { backgroundColor: '$desktopSurfaceMuted', color: '$muted', opacity: 1 },
          } as const)
        : {})}
      {...(height !== undefined && props.height === undefined
        ? { height, minHeight: height, fontSize: 14, ...(!isWeb ? { paddingVertical: 0 } : {}) }
        : {})}
      {...props}
      {...(props.appearance === 'search' ? { borderRadius: '$circle' } : {})}
      onPress={(event) => {
        props.onPress?.(event);
        if (props.type !== 'time' || props.disabled || props.readOnly || event.defaultPrevented) return;
        const input = event.currentTarget as unknown as { showPicker?: () => void };
        try {
          input.showPicker?.();
        } catch {
          // Unsupported/blocked native pickers keep the input editable through the normal browser UI.
        }
      }}
    />
  );
});

export type InputProps = GetProps<typeof Input>;
