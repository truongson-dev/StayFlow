import { createContext, useContext, type ComponentProps } from 'react';
import { YStack } from '@di/ui';

const Checked = createContext(false);
type Props = ComponentProps<typeof YStack> & {
  checked: boolean;
  disabled?: boolean;
  unstyled?: boolean;
  onCheckedChange: (checked: boolean) => void;
};
function Track({ checked, disabled, onCheckedChange, children, unstyled, ...props }: Props) {
  void unstyled;
  return (
    <Checked.Provider value={checked}>
      <YStack
        {...props}
        unstyled={unstyled}
        role="switch"
        aria-checked={checked}
        aria-disabled={disabled}
        focusable={!disabled}
        disabled={disabled}
        onPress={() => {
          if (!disabled) onCheckedChange(!checked);
        }}
        onKeyDown={(event) => {
          if (event.key === ' ' || event.key === 'Enter') {
            event.preventDefault();
            if (!disabled) onCheckedChange(!checked);
          }
        }}
      >
        {children}
      </YStack>
    </Checked.Provider>
  );
}
function Thumb(props: ComponentProps<typeof YStack>) {
  const checked = useContext(Checked);
  return <YStack {...props} transition="quick" x={checked ? 18 : 0} pointerEvents="none" />;
}
export const Switch = Object.assign(Track, { Thumb });
