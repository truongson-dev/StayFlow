import { createContext, useContext, useMemo, useRef, type ComponentProps } from 'react';
import { StyleSheet, type ScrollView } from 'react-native';
import { FormScrollView as SharedFormScrollView } from '@di/ui/form-scroll-view.native';
import { FormScrollHostContext, type FormScrollHostValue } from './components/form-scroll-context';
import { keyboardRevealOffset } from './components/dialog-keyboard';
export { FormScrollHost } from '@di/ui/form-scroll-view.native';
const BottomInset = createContext(0);
export const ScrollBottomInsetProvider = BottomInset.Provider;
export function FormScrollView(props: ComponentProps<typeof SharedFormScrollView>) {
  const inset = useContext(BottomInset);
  const scroll = useRef<ScrollView>(null);
  const offset = useRef(0);
  const margin = props.margin ?? 0;
  const host = useMemo<FormScrollHostValue>(
    () => ({
      reveal(field, options) {
        const frame = scroll.current?.getNativeScrollRef();
        if (!field || !frame) return;
        frame.measureInWindow((_x, viewportTop, _w, viewport) =>
          field.measureInWindow((_fx, top, _fw, height) => {
            const band = options?.band;
            const next = keyboardRevealOffset({
              fieldTop: offset.current + top - viewportTop,
              fieldHeight: height,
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
    [margin],
  );
  const content = StyleSheet.flatten(props.contentContainerStyle);
  return (
    <FormScrollHostContext.Provider value={host}>
      <SharedFormScrollView
        {...props}
        ref={(node) => {
          scroll.current = node;
          if (typeof props.ref === 'function') props.ref(node);
          else if (props.ref) props.ref.current = node;
        }}
        onScroll={(event) => {
          offset.current = event.nativeEvent.contentOffset.y;
          props.onScroll?.(event);
        }}
        contentContainerStyle={
          inset && props.scrollEnabled !== false
            ? [
                props.contentContainerStyle,
                {
                  paddingBottom:
                    Number(content?.paddingBottom ?? content?.paddingVertical ?? content?.padding ?? 0) + inset,
                },
              ]
            : props.contentContainerStyle
        }
      />
    </FormScrollHostContext.Provider>
  );
}
