import { applicationColors } from '../mobile-ui';
import { colorAlpha } from './mobile-icon-frame';

/** Raised dark surface with a quiet light edge, using the existing palette. */
export const mobileDarkCardFrame = {
  backgroundColor: '$gray3',
  borderColor: colorAlpha(applicationColors.surfaceWhiteLiteral, 0.08),
  borderWidth: 0.5,
  shadowOpacity: 0,
  elevation: 0,
} as const;

/** Shared frame props for existing mobile Cards; each list retains its own padding and content. */
export const mobileListCardFrame = {
  borderRadius: 16,
  borderWidth: 1,
  borderColor: '$operationsBorderThemed',
  backgroundColor: '$surfaceWhiteThemed',
  shadowColor: '$shadowColor',
  shadowOpacity: 0.7,
  shadowOffset: { width: 0, height: 3 },
  shadowRadius: 8,
  elevation: 3,
  '$theme-dark': mobileDarkCardFrame,
} as const;
