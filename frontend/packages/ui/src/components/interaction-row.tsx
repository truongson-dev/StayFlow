import { styled } from 'tamagui';
import { Button } from './button';

/** One padded hit/hover/focus surface for list rows; actions remain sibling controls. */
export const InteractionRow = styled(Button, {
  name: 'InteractionRow',
  intent: 'ghost',
  height: 'auto',
  minHeight: 44,
  minWidth: 0,
  justifyContent: 'flex-start',
  paddingHorizontal: 12,
  paddingVertical: 10,
  borderRadius: 8,
});
