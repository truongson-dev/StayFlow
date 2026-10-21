import type { SvgAssetSource } from '../assets/types';

export interface SvgAssetProps {
  asset: SvgAssetSource;
  width?: number | `${number}%`;
  height?: number;
  /** Accessible image description; omit for decorative artwork. */
  label?: string;
  testID?: string;
}
