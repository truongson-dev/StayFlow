import type { ComponentRef, ComponentProps } from 'react';
import { YStack, XStack, type DonutSlice } from '@di/ui';
export { Image, ScrollView, Spinner, Text, XStack, YStack } from '@di/ui';
export { isWeb } from './platform';
export type TamaguiElement = ComponentRef<typeof YStack>;
export type XStackProps = ComponentProps<typeof XStack>;
export type ColorTokens = DonutSlice['color'];
