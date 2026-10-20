import { YStack } from 'tamagui';

/** The round mark of a radio: an outlined circle, with a filled dot once chosen. */
export function RadioMark({ selected }: { selected: boolean }) {
  return (
    <YStack
      width={18}
      height={18}
      flexShrink={0}
      borderRadius={9}
      borderWidth={1}
      borderColor={selected ? '$primary' : '$borderColor'}
      alignItems="center"
      justifyContent="center"
    >
      {selected && <YStack width={10} height={10} borderRadius={5} backgroundColor="$primary" />}
    </YStack>
  );
}
