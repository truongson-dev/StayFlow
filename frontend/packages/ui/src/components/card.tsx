import { Card as TamaguiCard, YStack, isWeb, styled, withStaticProperties, type GetProps } from 'tamagui';

const CardFrame = styled(TamaguiCard, {
  name: 'UICard',
  backgroundColor: '$background',
  borderColor: '$borderColor',
  borderWidth: 0,
  shadowColor: '$primary',
  shadowOpacity: 0.09,
  shadowRadius: 12,
  shadowOffset: { width: 0, height: 0 },
  ...(!isWeb ? { elevation: 2 } : {}),
  borderRadius: '$radius.surface',
  padding: 0,
  gap: 0,
  overflow: 'hidden',
});

// Converted from the Nova Header/Body/Footer slot layout, without canvas coordinates.
export const CardContent = styled(YStack, {
  name: 'UICardContent',
  padding: '$lg',
  gap: '$sm',
  minHeight: '$cardSection',
  justifyContent: 'center',
});
export const CardHeader = CardContent;
export const CardFooter = styled(CardContent, { name: 'UICardFooter', backgroundColor: '$cardFooter' });
export const Card = withStaticProperties(CardFrame, { Header: CardHeader, Footer: CardFooter, Content: CardContent });

export type CardProps = GetProps<typeof Card>;
