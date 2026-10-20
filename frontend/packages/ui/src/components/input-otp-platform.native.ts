import { Platform } from 'react-native';

export const otpEditingLayerOpacity = Platform.OS === 'android' ? 0.001 : 1;
