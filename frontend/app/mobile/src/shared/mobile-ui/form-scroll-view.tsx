import { createContext, useContext, type ComponentProps } from 'react';
import { ScrollView } from '@di/ui';
const BottomInset = createContext(0);
export const ScrollBottomInsetProvider = BottomInset.Provider;
export function FormScrollView(props: ComponentProps<typeof ScrollView>) {
  const inset = useContext(BottomInset);
  return (
    <ScrollView
      {...props}
      contentContainerStyle={{
        ...(typeof props.contentContainerStyle === 'object' ? props.contentContainerStyle : {}),
        ...(inset && props.scrollEnabled !== false ? { paddingBottom: inset } : {}),
      }}
    />
  );
}
