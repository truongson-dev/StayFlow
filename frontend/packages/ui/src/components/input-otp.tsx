import { useRef, useState, type ComponentRef, type Ref } from 'react';
import { XStack, YStack, isWeb, type TextProps, type YStackProps } from 'tamagui';

import { Input, type InputProps } from './input';
import { Text } from './typography';
import { setControlRef } from './form-scope';
import { otpEditingLayerOpacity } from './input-otp-platform';
import { useUiText } from '../i18n/use-ui-text';

// Structural web capabilities keep the shared module typecheckable without DOM libs on Native.
type SelectionInput = {
  selectionStart: number | null;
  selectionEnd: number | null;
  focus(): void;
  setSelectionRange(start: number, end: number): void;
};
type CodeFrame = {
  querySelector(selector: 'input'): SelectionInput | null;
  getBoundingClientRect(): { left: number; width: number };
};

export type InputOTPProps = Omit<
  InputProps,
  'value' | 'defaultValue' | 'onChangeText' | 'maxLength' | 'secureTextEntry'
> & {
  value?: string;
  /** Draw native code cells over one accessible input, keeping paste/autofill in one field. */
  visualCells?: boolean;
  defaultValue?: string;
  length?: number;
  onChangeText?: (value: string) => void;
  onComplete?: (value: string) => void;
  containerProps?: YStackProps;
  cellProps?: YStackProps;
  textProps?: TextProps;
  gap?: YStackProps['gap'];
  segmented?: boolean;
  /** The input that takes the code (the first cell when `segmented`), e.g. for a `FieldGroup control`. */
  ref?: Ref<ComponentRef<typeof Input>>;
};

export function InputOTP({
  value,
  defaultValue = '',
  length = 6,
  onChangeText,
  onComplete,
  onFocus,
  onBlur,
  containerProps,
  cellProps,
  textProps,
  gap = '$sm',
  segmented = false,
  visualCells = false,
  ref,
  ...props
}: InputOTPProps) {
  const t = useUiText();
  if (!Number.isInteger(length) || length < 1 || length > 12)
    throw new RangeError('OTP length must be between 1 and 12');
  const [internalValue, setInternalValue] = useState(defaultValue.replace(/\D/g, '').slice(0, length));
  const [focused, setFocused] = useState(false);
  const [selection, setSelection] = useState({ start: 0, end: 0 });
  const refs = useRef<Array<ComponentRef<typeof Input> | null>>([]);
  const code = (value ?? internalValue).replace(/\D/g, '').slice(0, length);

  if (segmented)
    return (
      <XStack maxWidth="100%" alignSelf="center" gap={gap} {...containerProps}>
        {Array.from({ length }, (_, index) => (
          <Input
            key={index}
            {...props}
            ref={(node) => {
              refs.current[index] = node;
              if (index === 0) setControlRef(ref, node);
            }}
            aria-label={`${props['aria-label'] ?? t('Mã xác minh')} ${index + 1}/${length}`}
            value={code[index] ?? ''}
            width="$otpHeight"
            flexShrink={1}
            minWidth={0}
            height="$otpHeight"
            paddingHorizontal={0}
            paddingVertical={0}
            textAlign="center"
            textAlignVertical="center"
            fontSize="$otp"
            lineHeight="$otp"
            selectTextOnFocus
            onFocus={onFocus}
            onBlur={onBlur}
            keyboardType="number-pad"
            inputMode="numeric"
            maxLength={length}
            autoComplete={index === 0 ? 'one-time-code' : 'off'}
            onKeyPress={(event) => {
              if ('key' in event.nativeEvent && event.nativeEvent.key === 'Backspace' && !code[index] && index > 0) {
                const previous = Math.min(index, code.length) - 1;
                if (previous < 0) {
                  refs.current[0]?.focus();
                  return;
                }
                const next = code.slice(0, previous) + code.slice(previous + 1);
                if (value === undefined) setInternalValue(next);
                onChangeText?.(next);
                refs.current[previous]?.focus();
              }
            }}
            onChangeText={(text) => {
              if (text === '' && !code[index]) return;
              const digits = text.replace(/\D/g, '');
              const start = digits.length >= length ? 0 : Math.min(index, code.length);
              const next = (code.slice(0, start) + digits + code.slice(start + Math.max(1, digits.length))).slice(
                0,
                length,
              );
              if (value === undefined) setInternalValue(next);
              onChangeText?.(next);
              if (next.length === length) onComplete?.(next);
              refs.current[
                digits.length ? Math.min(start + digits.length, length - 1) : Math.max(0, start - 1)
              ]?.focus();
            }}
          />
        ))}
      </XStack>
    );

  const updateCode = (text: string) => {
    const next = text.replace(/\D/g, '').slice(0, length);
    if (value === undefined) setInternalValue(next);
    if (next !== code) {
      onChangeText?.(next);
      if (next.length === length) onComplete?.(next);
    }
  };
  const input = (
    <Input
      ref={ref}
      aria-label={t('Mã xác minh')}
      {...props}
      value={code}
      maxLength={length * 4}
      autoComplete="one-time-code"
      keyboardType="number-pad"
      inputMode="numeric"
      width="100%"
      height="$otpHeight"
      minHeight="$otpHeight"
      fontSize={24}
      textAlign="center"
      autoCorrect={false}
      autoCapitalize="none"
      {...(!isWeb && visualCells
        ? { backgroundColor: 'transparent', borderWidth: 0, color: 'transparent', caretHidden: true }
        : {})}
      onSelectionChange={(event) => {
        setSelection(event.nativeEvent.selection);
        props.onSelectionChange?.(event);
      }}
      onFocus={(event) => {
        setFocused(true);
        onFocus?.(event as Parameters<NonNullable<typeof onFocus>>[0]);
      }}
      onBlur={(event) => {
        setFocused(false);
        onBlur?.(event as Parameters<NonNullable<typeof onBlur>>[0]);
      }}
      onChangeText={updateCode}
    />
  );

  // Grid places the input and its visual cells in the same flow area, without coordinates.
  // Native visual cells need an intentional overlay: one real input owns keyboard, paste,
  // autofill and accessibility. Decorative cells never create extra focus targets.
  if (!isWeb && visualCells)
    return (
      <YStack width="100%" {...containerProps}>
        <XStack
          gap={gap}
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          {Array.from({ length }, (_, index) => (
            <YStack
              key={index}
              flex={1}
              minWidth={0}
              height="$otpHeight"
              borderWidth={1}
              borderRadius="$otp"
              backgroundColor="$background"
              borderColor={focused && index === Math.min(selection.start, length - 1) ? '$primary' : '$borderColor'}
              alignItems="center"
              justifyContent="center"
              opacity={props.disabled ? 0.5 : 1}
              {...cellProps}
            >
              <Text fontSize="$otp" lineHeight="$otp" fontWeight="$otp" {...textProps}>
                {code[index] ?? ''}
              </Text>
            </YStack>
          ))}
        </XStack>
        {/* Make the native editing layer visually imperceptible: Android can paint composed text
            despite a transparent text color. A nonzero alpha keeps Android accessibility visibility and touch handling for
            keyboard input, selection, autofill and accessibility. */}
        <YStack position="absolute" top={0} bottom={0} left={0} right={0} opacity={otpEditingLayerOpacity}>
          {input}
        </YStack>
      </YStack>
    );
  if (!isWeb)
    return (
      <YStack width="100%" {...containerProps}>
        {input}
      </YStack>
    );
  return (
    <YStack maxWidth="100%" alignSelf="center" {...containerProps}>
      <div
        // The frame shrinks to the cells and centers itself, so pointer columns match the cells.
        style={{ display: 'grid', maxWidth: '100%', minWidth: 0, alignSelf: 'center' }}
        onSelect={(event) => {
          const target = event.target as unknown as SelectionInput;
          setSelection({ start: target.selectionStart ?? 0, end: target.selectionEnd ?? 0 });
        }}
        onPointerDown={(event) => {
          if (props.disabled || props.readOnly) return;
          const input = (event.currentTarget as unknown as CodeFrame).querySelector('input');
          if (!input) return;
          event.preventDefault();
          const bounds = (event.currentTarget as unknown as CodeFrame).getBoundingClientRect();
          const index = Math.min(
            code.length,
            length - 1,
            Math.max(0, Math.floor((event.clientX - bounds.left) / (bounds.width / length))),
          );
          input.focus();
          input.setSelectionRange(index, Math.min(index + 1, code.length));
          setSelection({ start: index, end: Math.min(index + 1, code.length) });
        }}
        onPaste={(event) => {
          if (props.disabled || props.readOnly) return;
          event.preventDefault();
          const input = (event.currentTarget as unknown as CodeFrame).querySelector('input');
          const digits = (event.clipboardData as unknown as { getData(type: string): string })
            .getData('text')
            .replace(/\D/g, '');
          if (!digits || !input) return;
          const start = digits.length >= length ? 0 : (input.selectionStart ?? code.length);
          const end = digits.length >= length ? code.length : (input.selectionEnd ?? code.length);
          updateCode(code.slice(0, start) + digits + code.slice(end));
          const caret = Math.min(start + digits.length, length);
          requestAnimationFrame(() => {
            input.setSelectionRange(caret, caret);
            setSelection({ start: caret, end: caret });
          });
        }}
      >
        <div style={{ gridArea: '1 / 1', minWidth: 0 }} aria-hidden="true">
          <XStack gap={gap} pointerEvents="none" width="100%">
            {Array.from({ length }, (_, index) => (
              <YStack
                key={index}
                width="$otpHeight"
                minWidth={0}
                height="$otpHeight"
                flexShrink={1}
                borderWidth={1}
                borderRadius="$otp"
                backgroundColor="$background"
                borderColor={
                  focused &&
                  (selection.end > selection.start
                    ? index >= selection.start && index < selection.end
                    : index === Math.min(selection.start, length - 1))
                    ? '$primary'
                    : '$borderColor'
                }
                alignItems="center"
                justifyContent="center"
                opacity={props.disabled ? 0.5 : 1}
                {...cellProps}
              >
                <Text fontSize="$otp" lineHeight="$otp" fontWeight="$otp" {...textProps}>
                  {code[index] ?? ''}
                </Text>
              </YStack>
            ))}
          </XStack>
        </div>
        {/* The editing layer takes the cells' width instead of the input's intrinsic width, and
            owns invisibility: disabled/busy Input styles may reset the field's own opacity and
            frame, but nothing inside this layer can paint over the code cells. */}
        <div style={{ gridArea: '1 / 1', width: 0, minWidth: '100%', opacity: 0 }}>{input}</div>
      </div>
    </YStack>
  );
}
