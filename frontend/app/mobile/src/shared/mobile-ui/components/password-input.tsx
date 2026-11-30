import { forwardRef, useState, type ComponentRef } from 'react';
import { isWeb } from '../primitives';

import { Eye, EyeOff, LockKeyhole } from '../icons';
import { Button } from '@di/ui';
import { InputField, type InputFieldProps } from './input-field';

export type PasswordInputProps = Omit<InputFieldProps, 'secureTextEntry' | 'type'> & {
  showPasswordLabel: string;
  hidePasswordLabel: string;
};

export const PasswordInput = forwardRef<ComponentRef<typeof InputField>, PasswordInputProps>(function PasswordInput(
  { containerProps, showPasswordLabel, hidePasswordLabel, ...props },
  ref,
) {
  const [visible, setVisible] = useState(false);
  return (
    <InputField
      ref={ref}
      containerProps={containerProps}
      startAdornment={<LockKeyhole size={isWeb ? 22 : 18} />}
      endAdornment={
        <Button
          width="$field"
          minWidth={0}
          height="$field"
          padding={0}
          intent="ghost"
          disabled={props.disabled}
          aria-label={visible ? hidePasswordLabel : showPasswordLabel}
          aria-pressed={visible}
          onPress={() => setVisible((previous) => !previous)}
        >
          {visible ? <EyeOff size={isWeb ? 22 : 18} /> : <Eye size={isWeb ? 22 : 18} />}
        </Button>
      }
      {...props}
      {...(isWeb ? { type: visible ? 'text' : 'password' } : { secureTextEntry: !visible })}
    />
  );
});
