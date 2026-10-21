import { TextArea, styled } from 'tamagui';

/** R7-18: the placeholder uses the shared muted `$placeholderColor`, like `Input`, so an empty field never looks filled. */
export const MultilineInput = styled(TextArea, {
  name: 'UIMultilineInput',
  minHeight: 120,
  width: '100%',
  minWidth: 0,
  borderWidth: 1,
  borderRadius: 8,
  borderColor: '$operationsControlBorderThemed',
  backgroundColor: '$background',
  color: '$color',
  placeholderTextColor: '$placeholderColor',
  padding: 12,
  fontSize: 14,
  lineHeight: 20,
  focusStyle: { borderColor: '$primary', outlineWidth: 0 },
});
