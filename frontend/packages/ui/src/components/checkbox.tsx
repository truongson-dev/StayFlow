import { forwardRef, useState, type ComponentRef } from 'react';
import { Checkbox as TamaguiCheckbox, styled, type CheckboxProps as TamaguiCheckboxProps } from 'tamagui';

import { Check, Minus } from '../icons';
import { filledInsetFocus, insetFocus } from './interaction-feedback';

const Frame = styled(TamaguiCheckbox, {
  unstyled: true,
  alignItems: 'center',
  justifyContent: 'center',
  name: 'UICheckbox',
  width: '$checkbox',
  height: '$checkbox',
  padding: 0,
  borderRadius: '$checkbox',
  borderWidth: 1,
  borderColor: '$borderColor',
  backgroundColor: '$background',
  focusVisibleStyle: insetFocus,
  disabledStyle: { opacity: 0.5 },
});

export type CheckboxProps = TamaguiCheckboxProps;

export const Checkbox = forwardRef<ComponentRef<typeof TamaguiCheckbox>, CheckboxProps>(function Checkbox(
  { checked, defaultChecked = false, onCheckedChange, children, ...props },
  ref,
) {
  const [internal, setInternal] = useState(defaultChecked);
  const current = checked ?? internal;
  return (
    <Frame
      ref={ref}
      checked={current}
      backgroundColor={current ? '$primary' : '$background'}
      focusVisibleStyle={current ? filledInsetFocus : insetFocus}
      {...props}
      activeStyle={{ backgroundColor: '$primary', ...props.activeStyle }}
      onCheckedChange={(next) => {
        if (checked === undefined) setInternal(next);
        onCheckedChange?.(next);
      }}
    >
      <TamaguiCheckbox.Indicator>
        {children ??
          (current === 'indeterminate' ? <Minus color="$primaryForeground" /> : <Check color="$primaryForeground" />)}
      </TamaguiCheckbox.Indicator>
    </Frame>
  );
});
