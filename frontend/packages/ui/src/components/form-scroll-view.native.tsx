import { useMemo, useRef, type ReactNode, type Ref, type RefObject } from 'react';
import { ScrollView, type ScrollViewProps } from 'react-native';
import { keyboardRevealOffset } from './dialog-keyboard';
import { FormScrollHostContext, type FormScrollHostValue } from './form-scroll-context';
import { setControlRef } from './form-scope';

/**
 * Lets a failed submit scroll the first invalid field of a native form into view before it takes focus. `scroll` is
 * the screen's or dialog's `ScrollView` and `offset` its current vertical offset, kept by its `onScroll`; `margin`
 * keeps that much room under the field (a pinned footer). A field already in full view does not move; otherwise it
 * gets the same placement as the keyboard reveal of `ContentDialog`. A caller that draws over part of the screen (the
 * onboarding guide) passes `band` to keep the field inside the window band it leaves free, and `animated: false` to
 * jump instead of scrolling.
 */
export function FormScrollHost({
  scroll,
  offset,
  margin = 0,
  children,
}: {
  scroll: RefObject<ScrollView | null>;
  offset: RefObject<number>;
  margin?: number;
  children: ReactNode;
}) {
  const value = useMemo<FormScrollHostValue>(
    () => ({
      reveal(field, options) {
        const frame = scroll.current?.getNativeScrollRef();
        if (!field || !frame) return;
        const band = options?.band;
        frame.measureInWindow((_x, viewportTop, _width, viewport) =>
          field.measureInWindow((_fieldX, top, _fieldWidth, fieldHeight) => {
            const next = keyboardRevealOffset({
              fieldTop: offset.current + top - viewportTop,
              fieldHeight,
              margin: band ? Math.max(margin, viewportTop + viewport - band.bottom) : margin,
              marginTop: band ? Math.max(0, band.top - viewportTop) : 0,
              viewport,
              offset: offset.current,
            });
            if (next !== null) scroll.current?.scrollTo({ y: next, animated: options?.animated ?? true });
          }),
        );
      },
    }),
    [scroll, offset, margin],
  );
  return <FormScrollHostContext.Provider value={value}>{children}</FormScrollHostContext.Provider>;
}

/**
 * A `ScrollView` that is the `FormScrollHost` of the forms inside it: it keeps its own scroll offset, so a failed
 * submit scrolls a hidden invalid field into view. Takes every `ScrollView` prop; `ref` reaches the `ScrollView`.
 */
export function FormScrollView({
  ref,
  margin,
  onScroll,
  scrollEventThrottle = 100,
  ...props
}: ScrollViewProps & { ref?: Ref<ScrollView>; margin?: number }) {
  const scroll = useRef<ScrollView>(null);
  const offset = useRef(0);
  return (
    <FormScrollHost scroll={scroll} offset={offset} margin={margin}>
      <ScrollView
        {...props}
        ref={(node) => {
          scroll.current = node;
          setControlRef(ref, node);
        }}
        scrollEventThrottle={scrollEventThrottle}
        onScroll={(event) => {
          offset.current = event.nativeEvent.contentOffset.y;
          onScroll?.(event);
        }}
      />
    </FormScrollHost>
  );
}
