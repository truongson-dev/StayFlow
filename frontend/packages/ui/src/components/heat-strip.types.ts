import type { ComponentType } from 'react';
import type { IconProps } from '../icons';
import type { BpmnMapTone } from './bpmn-map.types';

export interface HeatBadgeProps {
  /** Drawn when there is no icon. */
  number?: number;
  /** Drawn instead of the number. */
  icon?: ComponentType<IconProps>;
  tone?: BpmnMapTone | null;
  /** Diameter of the circle in px; 40 in a strip, smaller in a list row. */
  size?: number;
  /** Soft rings in the heat's colour around the circle; they take room in the layout. */
  glow?: boolean;
}
