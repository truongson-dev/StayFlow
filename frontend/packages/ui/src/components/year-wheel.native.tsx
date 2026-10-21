import { memo, useCallback, useEffect, useRef, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { YStack } from 'tamagui';
import { Text } from './typography';
import { nearestRow, YEAR_WHEEL_ROW, yearWheelRowLook, type YearWheelProps } from './year-wheel.types';
export type { YearWheelProps } from './year-wheel.types';

const Row = memo(function Row({
  year,
  distance,
  onChoose,
}: {
  year: number;
  distance: number;
  onChoose: (year: number) => void;
}) {
  const { scale, opacity } = yearWheelRowLook(distance);
  return (
    <Pressable
      accessible={false}
      style={{ height: YEAR_WHEEL_ROW, alignItems: 'center', justifyContent: 'center' }}
      onPress={() => onChoose(year)}
    >
      <Text
        fontSize={24}
        lineHeight={YEAR_WHEEL_ROW}
        fontWeight={distance === 0 ? '700' : '400'}
        color={distance === 0 ? '$actionTextThemed' : '$color'}
        opacity={opacity}
        scale={scale}
      >
        {year}
      </Text>
    </Pressable>
  );
});

/**
 * Year wheel for Android and iOS: a vertical `ScrollView` that snaps every row to the middle (`snapToInterval`),
 * so the platform's own momentum and snapping do the work. The row in the band is the value; it follows the scroll
 * and the wheel scrolls to a value that changes from outside ("current year"). A tap on a row chooses that year
 * (`onChoose`); a scroll, which the `ScrollView` takes over from the row's press, never does.
 */
export function YearWheel({ years, value, onValueChange, onChoose, label, rows = 7 }: YearWheelProps) {
  const scroller = useRef<ScrollView>(null);
  const index = Math.max(0, years.indexOf(value));
  const [active, setActive] = useState(index);
  // Where the wheel opens. React Native applies `contentOffset` at the first layout, so the band shows the value's year
  // from the first frame; a `scrollTo` before the content is laid out is dropped. It stays the one object the wheel
  // opened with, since a new one would scroll the list again.
  const [openAt] = useState(() => ({ x: 0, y: index * YEAR_WHEEL_ROW }));
  // The row a scroll that the wheel itself started is heading for, so its passing rows are not reported as input.
  const heading = useRef<number | null>(null);
  // The row the user scrolled to last, so the echo of it as `value` does not scroll the wheel again.
  const echoed = useRef<number | null>(null);
  const latest = useRef({ years, value, onValueChange, onChoose });
  latest.current = { years, value, onValueChange, onChoose };
  const height = rows * YEAR_WHEEL_ROW;
  const inset = ((rows - 1) / 2) * YEAR_WHEEL_ROW;

  // Only a new value moves the wheel; `active` is where it is now.
  useEffect(() => {
    if (echoed.current === index || active === index) return;
    heading.current = index;
    scroller.current?.scrollTo({ y: index * YEAR_WHEEL_ROW, animated: true });
  }, [index]);

  const choose = useCallback((year: number) => latest.current.onChoose(year), []);

  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const row = nearestRow(event.nativeEvent.contentOffset.y, latest.current.years.length);
    setActive(row);
    if (heading.current !== null) {
      if (row === heading.current) heading.current = null;
      return;
    }
    const year = latest.current.years[row];
    if (year !== undefined && year !== latest.current.value) {
      echoed.current = row;
      latest.current.onValueChange(year);
    }
  };
  const settled = () => {
    heading.current = null;
    echoed.current = null;
  };
  const step = (direction: 1 | -1) => {
    const year = years[Math.min(years.length - 1, Math.max(0, index + direction))];
    if (year !== undefined && year !== value) onValueChange(year);
  };

  return (
    <YStack
      height={height}
      flexShrink={0}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ text: String(value) }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(event) => step(event.nativeEvent.actionName === 'increment' ? 1 : -1)}
    >
      {/* The band is the one overlay: a native ScrollView has no background that stays put while it scrolls. */}
      <View style={[StyleSheet.absoluteFill, { justifyContent: 'center', pointerEvents: 'none' }]}>
        <YStack
          height={YEAR_WHEEL_ROW}
          backgroundColor="$subtle"
          borderTopWidth={1}
          borderBottomWidth={1}
          borderColor="$borderColor"
        />
      </View>
      <ScrollView
        ref={scroller}
        showsVerticalScrollIndicator={false}
        snapToInterval={YEAR_WHEEL_ROW}
        snapToAlignment="start"
        decelerationRate="fast"
        scrollEventThrottle={16}
        nestedScrollEnabled
        contentContainerStyle={{ paddingVertical: inset }}
        contentOffset={openAt}
        onScroll={onScroll}
        onScrollBeginDrag={() => {
          heading.current = null;
        }}
        onMomentumScrollEnd={settled}
        onScrollEndDrag={settled}
      >
        {years.map((year, row) => (
          <Row key={year} year={year} distance={Math.min(4, Math.abs(row - active))} onChoose={choose} />
        ))}
      </ScrollView>
    </YStack>
  );
}
