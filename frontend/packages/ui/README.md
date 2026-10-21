# Shared UI (`@di/ui`)

The one Tamagui library for web and native: components, tokens, themes, icons and illustrations used by the Extension, Mobile, PWA and Console.

## Overview

- Layout, colors, radii and type come from Penpot (`Extension`, token set `extension-auth-fidelity`) and live in shared tokens; the company primary is `#186E88` (`brandColors` in `src/application-colors.ts`).
- Presentation only: no business validation, API calls or business packages.
- `.web` / `.native` file suffixes select the platform implementation inside the package; apps import the same names.
- The library is a sibling of the FSD layers: apps, pages and widgets use it; headless packages never do ([frontend README](../../README.md#shared-ui-diui)).

## Getting started

From `frontend/`:

```bash
pnpm --filter @di/ui dev        # Vite preview of the component fixtures (preview/*.html)
pnpm --filter @di/ui typecheck  # tsc --noEmit
```

Append `?large` to a preview URL to inspect an app-wide size override.

## Usage

```tsx
import { Input, createUIConfig, UIProvider } from '@di/ui';

// Created once at module scope; the same config feeds the provider and Tamagui tooling.
const config = createUIConfig({ size: { field: 44, button: 48 } });

<UIProvider config={config}>{children}</UIProvider>;
```

- Omitted keys keep the Penpot values. Never create a config during render or nest providers with different configs.
- Each app picks a preset: Console, Extension and marketing use the desktop config (`createDesktopUIConfig`), Mobile uses the mobile config.
- Set `toastPlacement` on the provider at the app root (Extension `bottom-right`, Mobile and PWA `top`, Console `top-right`).
- Fonts (Roboto Condensed 400/500/600/700) are bundled; a custom `fontFamily` must be loaded by its owner.
- Icons are Lucide, exported by name from `@di/ui` (`lucide-react` on web, `@tamagui/lucide-icons-2` on native); apps need no SVG alias or direct icon imports.

## Project structure

```text
packages/ui/
├── src/
│   ├── index.ts            # public API
│   ├── design-tokens.ts    # source values and typed override contract
│   ├── config.ts           # merges overrides into Tamagui tokens, themes, fonts
│   ├── desktop-config.ts · mobile-config.ts   # per-platform presets
│   ├── provider.tsx        # UIProvider: config, theme, toast, cursor and focus modality
│   ├── components/         # reusable presentation and input behavior
│   ├── lib/                # React-free helpers (calendar, chart and BPMN scenes, focus modality, ...)
│   ├── i18n/               # `ui` text catalog (vi/en/ko)
│   └── assets/             # brand, icons, illustrations, fonts (see assets/README.md)
├── preview/                # fixtures for `pnpm dev`; not a product page
└── package.json            # `exports` = the only public entrypoints
```

## Conventions

### Entrypoints and ownership

- Public entrypoints are the `exports` of [package.json](package.json) (`@di/ui`, `@di/ui/config`, `@di/ui/assets`, `*.web` / `*.native` variants). Add new ones there only; never import `src/...` paths or `tamagui` from an app.
- Reusable presentation without business meaning belongs here; blocks with business meaning belong in widgets. Callers pass translated labels, data and state; components do not own business rules.
- Fixed copy comes from the `ui` catalog (`src/i18n`); do not hard-code language in components.

### Layout and tokens

- Normal-flow flex/stack layout. Avoid `position: absolute`; use it only where an overlay genuinely needs it (popovers, toasts, wheel bands).
- Use tokens and theme roles (`$primary`, `$actionTextThemed`, ...), not raw colors. Every typography token keeps line height at or above its size; use `<Text variant="display">` for large numerals.
- Buttons have one size per application (`size.button`: Extension 44, Mobile 36, Console 40) and take no per-call height, font, radius or color overrides. Choose an intent: `primary`, `outline`, `ghost` / `muted`, `link` (inline text only), `danger`.
- `Button compactIcon` / `compactAction` follow the surrounding density; do not override radius, padding or dimensions at the call site.
- Touch targets are at least 44 dp on native (compact 36 dp controls use hit slop).
- `Card`, `ContentActionCard` and `SelectionCard` share borderless themed shadows; do not add outlines per screen.

### Interaction

- Clickable list content uses `InteractionRow` (padding, radius, hover and inset focus on one hit target). Never simulate rows with ghost buttons or nest buttons in a card's primary action.
- Cursors are decided once by `UIProvider` (`CursorStyle`); components and screens do not set `cursor` for controls.
- Focus rings show for keyboard use only (`FocusModality`). An overlay that returns focus to its opener calls `restoreFocus` from `lib/focus-modality.ts`, not `element.focus()`.
- Dialogs: web `ContentDialog` keeps header and footer outside the scrolling body and takes actions through `footer`; native `ContentDialog` pins actions under the content. A native action that opens a system sheet (camera, picker) starts only after the dialog closed (`useDialogChoice`).
- Draggable navigation panels use the shared `ResizeDivider` (`@di/ui/resize-divider.web`).
- Search uses the capsule `SearchFilterBar`; filter criteria open in `FilterDialog` with caller-owned draft state.

### Dates and data display

- `DatePicker`, `DateRangePicker` and `DateTimeRangePicker` take and emit ISO civil dates (`YYYY-MM-DD`) and compute on UTC epoch days (`lib/calendar.ts`). Apps own validation and business bounds; Apply buttons are not disabled for validity.
- `TapeChart`, `DataTable`, charts (`DonutChart`, `TrendChart`, `MetricChart`, heatmap) and `BpmnMap` take plain data and translated labels; geometry lives in React-free `lib/*-scene.ts` files shared by web and native.
- Empty and failed-load screens use `EmptyState` and `LoadFailedState`, never red error blocks or raw error text.

### Feedback and forms

- Transient feedback uses `ToastNotice` (declarative) or `useAppToast().show` (event). Pass the request error object as `eventKey`; a toast the user dismissed is not shown again for the same event. Persistent states (loading, empty, failed load, workflow results) stay as screen content.
- One form model for every app: `useForm` with `Form`, `FormField`, `FieldGroup`, `Form.Submit` (`components/use-form.ts`, `.native.ts`, `submit-validation.ts`):
  - A problem shows only on its field and the first invalid field takes focus; no summary box and no toast for field problems.
  - No error before the first submit; afterwards errors follow edits and clear when fixed.
  - A wizard validates the current step on Next. An edit form's Save is disabled only while nothing changed (`requireDirty`). A blocked action is disabled with its reason (`blocked`).
  - Never disable an action because its input is invalid. Busy, loading and permission locks are fine.
  - Messages come from the feature's `*FieldErrors` map and are translated with `translateFieldErrors`; this package holds no validator.
- Chat composers keep Send disabled while there is nothing to send.

### Media

- Web media modal: `@di/ui/media-viewer.web`; native image viewing: `ImageViewer`; native video: `@di/ui/video-attachment.native`. Callers supply authenticated sources and translated labels.
- Media loads are bounded by `useMediaLoadBudget` (20 s); a stalled load shows the caller's failed state with retry.
- `AttachmentPicker` never uploads or authenticates; validation policy stays with the caller.

## Testing

- Unit tests are colocated (`*.test.ts(x)`) and run with `pnpm test` from `frontend/`.
- Browser fixtures: start `pnpm --filter @di/ui dev`, then `UI_FEEDBACK_URL=http://127.0.0.1:<port>/feedback.html pnpm exec vitest run tooling/verification/feedback-browser.test.ts` from `frontend/` (set `FE_BROWSER_EXECUTABLE` if the browser is outside Playwright's default). Date pickers use `/date-pickers.html?case=birth|stay|booking`.
- Android export checks JavaScript bundling only; it is not a device rendering test.

## Related

- [Frontend workspace](../../README.md) · [Shared assets](src/assets/README.md) · [Live verification](../../tooling/verification/README.md)
