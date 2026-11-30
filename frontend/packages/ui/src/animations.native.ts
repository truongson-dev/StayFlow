import { createAnimations } from '@tamagui/animations-react-native';

export const animations = createAnimations({
  celebrationBurst: { type: 'timing', duration: 550 },
  celebrationFloat: { type: 'timing', duration: 2400 },
  quick: { type: 'timing', duration: 150 },
  medium: { type: 'timing', duration: 300 },
  slow: { type: 'timing', duration: 450 },
});
