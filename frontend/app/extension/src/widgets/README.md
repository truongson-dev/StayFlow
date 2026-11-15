# Extension widgets

UI blocks of the receptionist extension that carry a real UX responsibility, such as the operations shell, room picker or channel chat.

- Add a slice only for an actual UX responsibility, not a placeholder; expose it through `index.ts`, which pages consume.
- Compose `@repo/features`, `@repo/entities`, `@repo/shared` and `@di/ui`; keep business rules in the shared packages and reusable UI in `@di/ui`.
- Never import pages, app wiring or other widget slices.
- Checkout progress is a read-only page; do not reintroduce removed checkout widgets through unused exports.
