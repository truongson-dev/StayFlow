/** Web-only document styling; the native implementation leaves OS scroll indicators intact. */
export function ScrollbarStyle() {
  return (
    <style>{`/* Shared web scroll treatment, including portals and dialogs. */
* {
  scrollbar-width: thin;
  scrollbar-color: color-mix(in srgb, currentColor 24%, transparent) transparent;
}
*::-webkit-scrollbar {
  width: 6px;
  height: 6px;
}
*::-webkit-scrollbar-track,
*::-webkit-scrollbar-corner {
  background: transparent;
}
*::-webkit-scrollbar-thumb {
  background: color-mix(in srgb, currentColor 24%, transparent);
  border-radius: 999px;
}
*::-webkit-scrollbar-thumb:hover {
  background: color-mix(in srgb, currentColor 40%, transparent);
}
`}</style>
  );
}
