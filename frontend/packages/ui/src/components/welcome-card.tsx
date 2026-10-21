import type { ReactNode } from 'react';
import { isWeb, Text, XStack, YStack, type TextProps } from 'tamagui';
import { SvgAsset } from './svg-asset';
import { diidCompanyAsset } from '../assets/brand/diid-company';
import { printWaveBandAsset } from '../assets/illustrations/print-wave-band';
import { printWaveCornerAsset } from '../assets/illustrations/print-wave-corner';
import { useUiText } from '../i18n/use-ui-text';

interface WelcomeCardProps {
  hotelName: string;
  greeting?: string;
  roomLabel?: string;
  qr: ReactNode;
  instructions?: string;
  services?: ReactNode;
  expiry?: string;
  message?: string;
  className?: string;
}
function Copy(props: TextProps) {
  return (
    <Text
      color="$operationsTextThemed"
      textAlign="center"
      fontSize={13}
      lineHeight={20}
      {...props}
      style={[isWeb ? { fontFamily: 'Roboto, sans-serif' } : {}, props.style]}
    />
  );
}

/** Penpot E18 paper composition; callers supply only supported content. */
export function WelcomeCard({
  hotelName,
  greeting,
  roomLabel,
  qr,
  instructions,
  services,
  expiry,
  message,
  className,
}: WelcomeCardProps) {
  const t = useUiText();
  return (
    <YStack
      className={className}
      width="100%"
      maxWidth={307}
      minHeight={464}
      backgroundColor="$surfaceWhiteLiteral"
      alignItems="center"
      paddingTop={16}
    >
      <SvgAsset asset={diidCompanyAsset} width={32} height={32} />
      <Copy fontSize={20} lineHeight={26} fontWeight="700" paddingHorizontal={12}>
        {hotelName}
      </Copy>
      {/* The card's language, not a fixed English line (R5-42); the print keeps its capitals. */}
      <Copy fontSize={8} lineHeight={16} letterSpacing={3} color="$primary" fontWeight="600" textTransform="uppercase">
        {t('Chào mừng quý khách')}
      </Copy>
      <YStack width="100%" marginTop={8}>
        <SvgAsset asset={printWaveBandAsset} width="100%" />
      </YStack>
      <YStack width="100%" alignItems="center" gap={6} paddingHorizontal={12}>
        {greeting && <Copy>{greeting}</Copy>}
        {roomLabel && (
          <Copy fontSize={13} lineHeight={20} fontWeight="700">
            {roomLabel}
          </Copy>
        )}
        {qr}
        {instructions && (
          <Copy fontSize={13} lineHeight={18}>
            {instructions}
          </Copy>
        )}
        {services && (
          <YStack alignItems="center" paddingTop={4}>
            {services}
          </YStack>
        )}
        {expiry && (
          <Copy fontSize={11} lineHeight={16} marginTop={10}>
            {expiry}
          </Copy>
        )}
      </YStack>
      <XStack width="100%" alignItems="flex-end" justifyContent="space-between" marginTop="auto" paddingTop={8}>
        <SvgAsset asset={printWaveCornerAsset} width={32} height={32} />
        {message && (
          <Copy flex={1} fontSize={10} lineHeight={15} fontStyle="italic" color="$primary" paddingBottom={10}>
            {message}
          </Copy>
        )}
        <YStack scaleX={-1}>
          <SvgAsset asset={printWaveCornerAsset} width={32} height={32} />
        </YStack>
      </XStack>
    </YStack>
  );
}
