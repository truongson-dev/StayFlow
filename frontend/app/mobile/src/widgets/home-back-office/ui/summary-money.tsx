import { Text } from '@di/ui';

/** Keep the caller's localized amount intact while giving its numeric part more emphasis. */
export function SummaryMoney({
  value,
  fontSize = 18,
  unitFontSize = 14,
  muted = false,
  textAlign = 'left',
}: {
  value: string;
  fontSize?: number;
  unitFontSize?: number;
  muted?: boolean;
  textAlign?: 'left' | 'right';
}) {
  // Named bold avoids the native font-face map resolving numeric 700 to medium.
  const lineHeight = Math.max(fontSize, unitFontSize) + 6;
  return (
    <Text
      fontSize={unitFontSize}
      lineHeight={lineHeight}
      fontWeight="400"
      textAlign={textAlign}
      color="$mobileTextSecondary"
    >
      {value.split(/([+−-]?\d[\d.,]*)/).map((part, index) =>
        index % 2 === 1 ? (
          <Text
            key={index}
            fontSize={fontSize}
            lineHeight={lineHeight}
            fontWeight="bold"
            color={muted ? '$mobileTextSecondary' : '$mobileTextPrimary'}
          >
            {part}
          </Text>
        ) : (
          part
        ),
      )}
    </Text>
  );
}
