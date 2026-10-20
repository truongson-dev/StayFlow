import { ScrollView, XStack, YStack } from 'tamagui';
import type { TapeChartViewportProps } from './tape-chart-viewport.types';

/** Native consumers keep TapeChart's existing layout; this fallback contains no browser dependencies. */
export function TapeChartViewport({ corner, header, rows, roomWidth }: TapeChartViewportProps) {
  return (
    <ScrollView>
      <XStack>
        {corner}
        {header}
      </XStack>
      {rows.map((row) => (
        <XStack key={row.id} height={row.height}>
          <YStack width={roomWidth}>{row.label()}</YStack>
          {row.cells()}
        </XStack>
      ))}
    </ScrollView>
  );
}
