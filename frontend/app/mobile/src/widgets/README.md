# Mobile widgets

Meaningful UI blocks composed from features, entities and `@di/ui` for mobile screens.

## Rules

- Add a slice only for a real UX responsibility; no placeholder slices. Expose each slice through `index.ts`.
- Compose `@repo/features`, `@repo/entities`, `@repo/shared` and `@di/ui`; keep business rules in shared packages and reusable UI in `@di/ui`.
- Widgets never import pages, app wiring or other widget slices.
- Widgets only present: App decides when dialogs and sheets open (for example `app/bootstrap/use-shift-ending.ts`, `use-guest-qr-hand-over.ts`, `use-app-update-surfaces.tsx`).

## Slices

- `app-update-sheet`: Play in-app update sheet. `attachment-image`: authenticated image attachment with the full-screen viewer.
- `auth-shell`: sign-in and recovery layout. `guest-qr-dialog`: guest QR hand-over to the checking-in staff's phone.
- `home-back-office`, `home-channels`, `management-dashboard`, `process-overview`, `staff-greeting`: Home blocks.
- `mobile-header`, `mobile-navigation`: shell header and bottom navigation. `task-card`: task card.
- `shift-ending-dialog`: shift-ending prompt (extend or release tasks). `voice-controls`: voice join/leave, permission sheet, participants.
- `work-shift`, `work-shift-gate`: duty start/end UI and the off-duty gate.
