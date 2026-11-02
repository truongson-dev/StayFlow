import { diidCompanyAsset } from '@di/ui';

/**
 * Console brand mark: the shared DIID asset (glyph and brand gradient unchanged)
 * clipped to a circle instead of a square.
 */
const xml = diidCompanyAsset.xml.replace('d="M0 0H512V512H0Z"', 'd="M256 0a256 256 0 1 1 0 512a256 256 0 1 1 0-512Z"');
const uri = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml);

export function BrandMark({ size = 56, label = 'DIID' }: { size?: number; label?: string }) {
  return (
    <img
      src={uri}
      width={size}
      height={size}
      alt={label}
      style={{
        display: 'block',
        borderRadius: '50%',
        boxShadow: '0 0 0 3px rgba(255,255,255,0.85), 0 6px 16px rgba(12,82,105,0.22)',
      }}
    />
  );
}
