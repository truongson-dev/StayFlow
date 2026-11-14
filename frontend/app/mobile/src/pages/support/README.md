# Mobile support

Hotel-scoped support requests: list, create, detail and reply.

## Public API

- `SupportPage` (see `index.ts`).

## Rules

- Reached from Settings; App owns modal and session wiring, the page owns list, creation, detail, draft confirmation and reply presentation.
- Reads, attachment routes and labels come from `entities/support`; submission and multipart upload from `features/manage-support-ticket`.
- Attachments: PNG/JPEG/WebP/PDF, at most five files and 10 MiB each (shared feature validation), chosen through Android system pickers.
- Replies share the `@di/ui` compact chat components with channel and task chat.
