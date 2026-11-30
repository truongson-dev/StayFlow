import { useRef, type ComponentRef } from 'react';
import { FieldGroup, Input } from '@di/ui';

/**
 * A free-text note on a task (completion remark, hand-back reason): a white bordered field that reads as a text area,
 * with the text starting at the top, instead of the flat grey single-line look (R6-10). With `name` inside a form, a
 * refused note shows its problem under the field and a failed submit focuses it.
 */
export function NoteInput({
  name,
  label,
  placeholder,
  value,
  maxLength,
  disabled,
  onChangeText,
  appearance = 'default',
}: {
  name?: string;
  label: string;
  placeholder: string;
  value: string;
  maxLength: number;
  disabled: boolean;
  onChangeText: (value: string) => void;
  appearance?: 'default' | 'completion';
}) {
  const ref = useRef<ComponentRef<typeof Input>>(null);
  const input = (
    <Input
      ref={ref}
      multiline
      height="auto"
      minHeight={appearance === 'completion' ? 104 : 88}
      maxHeight={160}
      paddingVertical={appearance === 'completion' ? 14 : 8}
      {...(appearance === 'completion' ? { paddingHorizontal: 16, fontSize: 14, color: '$mobileTextPrimary' } : {})}
      lineHeight={appearance === 'completion' ? 22 : 18}
      borderRadius={appearance === 'completion' ? 18 : '$field'}
      borderColor="$operationsInputBorderThemed"
      backgroundColor={appearance === 'completion' ? '$operationsSurfaceSubtleThemed' : '$surfaceWhiteThemed'}
      {...(appearance === 'completion' ? { placeholderTextColor: '$mobileTextSecondary' } : {})}
      textAlignVertical="top"
      maxLength={maxLength}
      accessibilityLabel={label}
      placeholder={placeholder}
      value={value}
      disabled={disabled}
      onChangeText={onChangeText}
    />
  );
  return name ? (
    <FieldGroup name={name} label={label} control={ref}>
      {input}
    </FieldGroup>
  ) : (
    input
  );
}
