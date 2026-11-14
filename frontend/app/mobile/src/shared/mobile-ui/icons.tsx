import { SvgAsset, useApplicationColor, type TextProps, type applicationColors } from '@di/ui';
export * from '@di/ui';
export function FileDown({ size = 24, color = '$color' }: { size?: number; color?: TextProps['color'] }) {
  const primary = useApplicationColor(
    (String(color).startsWith('$') ? String(color).slice(1) : 'actionTextThemed') as keyof typeof applicationColors,
  );
  const ink = String(color).startsWith('$') ? primary : String(color);
  const xml = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="${ink}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7z"/><path d="M14 2v4a2 2 0 0 0 2 2h4M12 18v-6m-3 3 3 3 3-3"/></svg>`;
  return (
    <SvgAsset
      width={size}
      height={size}
      asset={{ xml, uri: 'data:image/svg+xml,' + encodeURIComponent(xml), width: 24, height: 24 }}
    />
  );
}
