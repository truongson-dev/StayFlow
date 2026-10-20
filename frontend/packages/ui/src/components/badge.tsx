import { SizableText, styled } from 'tamagui';

export const Badge = styled(SizableText, {
  name: 'Badge',
  size: '$2',
  backgroundColor: '$backgroundHover',
  color: '$color',
  borderRadius: '$2',
  paddingHorizontal: '$2',
  paddingVertical: '$1',
  alignSelf: 'flex-start',
});
