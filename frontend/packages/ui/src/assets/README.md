# Shared assets

Brand marks, icons, illustrations and fonts of the presentation library, exported through `@di/ui`; not part of the headless `@repo/shared` package.

## Structure

```text
src/assets/
├── index.ts            # public exports (`@di/ui`, asset-only entrypoint `@di/ui/assets`)
├── types.ts            # asset types used by `SvgAsset`
├── manifest.json       # source groups, hashes and screen usage of the original authentication artwork
├── brand/              # company and operations brand marks, notification icon
├── icons/              # SVG icons with adjacent .ts modules
├── illustrations/      # SVG illustrations and web-only illustration components
├── fonts/              # bundled Roboto and Inter font files with licenses
└── console-login-background.png
```

## Conventions

- Reusable media lives here and is imported through `@di/ui`; apps never import files from this folder directly (the exports in [package.json](../../package.json) are the exceptions).
- Each SVG keeps its entire artwork group; an adjacent `.ts` module holds the exact XML and a lazy data URI. Render with `SvgAsset` (same API on web and native).
- Penpot exports keep the frame offset in the view box; `SvgAsset` normalizes it for react-native-svg. Do not hand-edit the exported XML to work around it.
- Artwork is original, text-free and contains no remote media, guest data or credentials; pages supply any data (names, QR codes). Do not copy third-party artwork.
- Web-only illustrations are `*.web.tsx` entrypoints listed in `package.json`; native screens use the SVG assets.
- Notification workers import only the asset-only entrypoint `@di/ui/assets`; `brand/notification-icon.ts` is a PNG because Chrome's notification loader rejects SVG data URIs.
- New media goes under a category folder here and is exposed through `@di/ui`; add no empty placeholders or source archives.
- `design-readback.md` records the design source readback for the original artwork.

## Related

- [Shared UI](../../README.md)
