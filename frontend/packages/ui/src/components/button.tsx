import { Button as TamaguiButton, View, styled, isWeb, type GetProps } from 'tamagui';
import { disabledTouch, filledInsetFocus, insetFocus, outsetFocus } from './interaction-feedback';
import { useControlGeometry } from './control-density';

const ButtonFrame = styled(TamaguiButton, {
  name: 'UIButton',
  unstyled: true,
  alignItems: 'center',
  justifyContent: 'center',
  flexDirection: 'row',
  fontFamily: '$body',
  size: '$button',
  height: '$button',
  minWidth: '$button',
  borderRadius: '$button',
  paddingHorizontal: '$lg',
  paddingVertical: '$sm',
  gap: '$sm',
  fontSize: '$button',
  fontWeight: '$button',
  letterSpacing: 0,
  backgroundColor: '$primary',
  color: '$primaryForeground',
  borderWidth: 1,
  borderColor: 'transparent',
  hoverStyle: { opacity: 0.9 },
  pressStyle: { opacity: 0.8 },
  focusVisibleStyle: filledInsetFocus,
  disabledStyle: { opacity: 0.5, ...disabledTouch },
  variants: {
    intent: {
      primary: {},
      // One size for every button; intents change only colors. Text off the primary fill uses themed roles so it
      // stays readable in dark mode.
      secondary: { backgroundColor: '$subtle', color: '$actionTextThemed', focusVisibleStyle: insetFocus },
      outline: {
        backgroundColor: '$background',
        color: '$actionTextThemed',
        borderColor: '$borderColor',
        borderWidth: 1,
        focusVisibleStyle: insetFocus,
      },
      muted: {
        backgroundColor: 'transparent',
        color: '$actionMutedThemed',
        hoverStyle: { color: '$actionTextThemed', opacity: 1 },
        // A disabled control stays hit-testable so the pointer can say `not-allowed`; it must not also answer the hover.
        disabledStyle: { color: '$actionMutedThemed' },
        focusVisibleStyle: insetFocus,
      },
      ghost: {
        backgroundColor: 'transparent',
        color: '$actionTextThemed',
        hoverStyle: { backgroundColor: '$operationsTabSurfaceThemed', opacity: 1 },
        pressStyle: { backgroundColor: '$subtle', opacity: 1 },
        disabledStyle: { backgroundColor: 'transparent' },
        focusVisibleStyle: insetFocus,
      },
      danger: { backgroundColor: '$actionDanger', color: '$primaryForeground' },
      link: {
        backgroundColor: 'transparent',
        color: '$actionTextThemed',
        height: 20,
        minWidth: 0,
        padding: 0,
        size: '$body',
        fontSize: '$body',
        fontWeight: '$body',
        borderRadius: 4,
        // The text fills the box edge to edge, so the ring goes just outside it instead of over the glyphs.
        focusVisibleStyle: outsetFocus,
      },
    },
    iconOnly: { true: { width: '$button', padding: 0 } },
    compactAction: { true: { height: 44, minWidth: 44, paddingHorizontal: 12, paddingVertical: 4, fontSize: 16 } },
    compactIcon: {
      true: { width: 44, height: 44, minWidth: 44, padding: 0, borderWidth: 0, borderRadius: '$radius.circle' },
    },
    invalid: { true: { borderColor: '$actionDanger' } },
  } as const,
});

export const Button = ButtonFrame.styleable<{ delayLongPress?: number }>((props, ref) => {
  const { height: controlHeight, actionHeight } = useControlGeometry();
  const primary =
    !props.iconOnly &&
    !props.compactIcon &&
    (props.intent === undefined || props.intent === 'primary' || props.intent === 'danger');
  const height = !isWeb && primary ? actionHeight : controlHeight;
  // Every action variant follows the surrounding density. Only inline links and explicitly measured cells opt out.
  const sized =
    height !== undefined &&
    props.height === undefined &&
    props.minHeight === undefined &&
    (props.intent !== 'link' || props.compactAction || props.compactIcon);
  return (
    <ButtonFrame
      ref={ref}
      {...(!isWeb ? { hitSlop: 4 } : {})}
      {...props}
      // Tamagui's Button drops className, so it travels on the render element. That element must not be a Button.Frame:
      // a nested Frame re-reads the size from context and its size padding (an unresolved token, so none) lands after
      // ours in the stylesheet and zeroes the padding. A bare View resolves the forwarded styles once.
      {...(isWeb && props.className && !props.render
        ? { render: <View render={<button type="button" />} className={props.className} /> }
        : {})}
      {...(sized
        ? {
            height,
            minHeight: height,
            minWidth: height,
            ...(props.iconOnly || props.compactIcon ? { width: height } : {}),
            paddingHorizontal: props.iconOnly || props.compactIcon ? 0 : 12,
            paddingVertical: 4,
            fontSize: 14,
          }
        : {})}
    />
  );
});

export type ButtonProps = GetProps<typeof Button>;
