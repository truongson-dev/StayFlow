import { Bed, ConciergeBell, Layers, MessageSquareText, Package, Settings, Siren, SlidersHorizontal } from '@di/ui';
import type { Task } from '@repo/entities/task';

/** Guest-facing presentation for the existing category contract. */
export const categoryIcons = {
  'house-keeping': Bed,
  supplies: Package,
  serving: ConciergeBell,
  maintenance: Settings,
  complaint: MessageSquareText,
  emergency: Siren,
  other: SlidersHorizontal,
} satisfies Record<Task['category'], typeof Layers>;
